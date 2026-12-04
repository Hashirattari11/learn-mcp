import { DurableObject } from "cloudflare:workers";

export interface DraftItem {
  productId: string;
  quantity: number;
}

export interface DraftOrder {
  customerId: string | null;
  items: DraftItem[];
  updatedAt: number;
}

export interface Owner {
  orgId: string;
  userId: string;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
  count: number;
}

const WINDOW_MS = 60_000;
const MAX_WRITES = 20;
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

function emptyDraft(): DraftOrder {
  return { customerId: null, items: [], updatedAt: Date.now() };
}

/**
 * One object per verified user (org:<orgId>:user:<userId>). It owns a draft
 * order and an exact write counter. The MCP handler stays stateless; every
 * request for the same name reaches this one object, so two parallel calls
 * cannot both read a stale counter.
 */
export class UserState extends DurableObject {
  private async read<T>(key: string): Promise<T | undefined> {
    return (await this.ctx.storage.get(key)) as T | undefined;
  }

  /** Bind the object to its owner on first use and refuse any other owner. */
  private async assertOwner(owner: Owner): Promise<void> {
    const stored = await this.read<Owner>("owner");
    if (stored === undefined) {
      await this.ctx.storage.put("owner", { orgId: owner.orgId, userId: owner.userId });
      return;
    }
    if (stored.orgId !== owner.orgId || stored.userId !== owner.userId) {
      throw new Error("TENANT_MISMATCH");
    }
  }

  async getDraft(owner: Owner): Promise<DraftOrder | null> {
    await this.assertOwner(owner);
    return (await this.read<DraftOrder>("draft")) ?? null;
  }

  async setCustomer(owner: Owner, customerId: string): Promise<DraftOrder> {
    await this.assertOwner(owner);
    const draft = (await this.read<DraftOrder>("draft")) ?? emptyDraft();
    const next: DraftOrder = { ...draft, customerId, updatedAt: Date.now() };
    await this.ctx.storage.put("draft", next);
    await this.ctx.storage.put("lastTouched", next.updatedAt);
    await this.ctx.storage.setAlarm(Date.now() + DRAFT_TTL_MS);
    return next;
  }

  async addItem(owner: Owner, item: DraftItem): Promise<DraftOrder> {
    await this.assertOwner(owner);
    const draft = (await this.read<DraftOrder>("draft")) ?? emptyDraft();
    const items = [...draft.items, item].slice(-50);
    const next: DraftOrder = { ...draft, items, updatedAt: Date.now() };
    await this.ctx.storage.put("draft", next);
    await this.ctx.storage.put("lastTouched", next.updatedAt);
    await this.ctx.storage.setAlarm(Date.now() + DRAFT_TTL_MS);
    return next;
  }

  async clearDraft(owner: Owner): Promise<void> {
    await this.assertOwner(owner);
    await this.ctx.storage.delete("draft");
    await this.ctx.storage.delete("lastTouched");
    await this.ctx.storage.deleteAlarm();
  }

  /**
   * Sliding-window counter. A Durable Object processes calls for one name
   * one at a time, so the read/prune/write sequence is atomic per user.
   */
  async checkWrite(owner: Owner): Promise<RateLimitResult> {
    await this.assertOwner(owner);
    const now = Date.now();
    const writes = (await this.read<number[]>("writes")) ?? [];
    const fresh = writes.filter((t) => now - t < WINDOW_MS);
    if (fresh.length >= MAX_WRITES) {
      await this.ctx.storage.put("writes", fresh);
      const retryAfterMs = Math.max(0, WINDOW_MS - (now - fresh[0]));
      return { allowed: false, retryAfterMs, count: fresh.length };
    }
    fresh.push(now);
    await this.ctx.storage.put("writes", fresh);
    if (fresh.length === 1) await this.ctx.storage.setAlarm(Date.now() + WINDOW_MS);
    return { allowed: true, retryAfterMs: 0, count: fresh.length };
  }

  /** Alarm: expire a draft untouched for 24h and prune old rate-limit ticks. */
  async alarm(): Promise<void> {
    const now = Date.now();
    const lastTouched = await this.read<number>("lastTouched");
    if (lastTouched !== undefined && now - lastTouched >= DRAFT_TTL_MS) {
      await this.ctx.storage.delete("draft");
      await this.ctx.storage.delete("lastTouched");
    }
    const writes = (await this.read<number[]>("writes")) ?? [];
    const fresh = writes.filter((t) => now - t < WINDOW_MS);
    if (fresh.length !== writes.length) {
      if (fresh.length === 0) await this.ctx.storage.delete("writes");
      else await this.ctx.storage.put("writes", fresh);
    }
    const draft = await this.read<DraftOrder>("draft");
    if (draft !== undefined || fresh.length > 0) {
      await this.ctx.storage.setAlarm(Date.now() + WINDOW_MS);
    }
  }
}


export interface CompanyUsageResult {
  allowed: boolean;
  count: number;
  limit: number;
  remaining: number;
  periodKey: string;
  resetAt: string;
}

function currentPeriodKey(now = new Date()): string {
  return now.toISOString().slice(0, 7); // YYYY-MM UTC
}

function nextMonthResetIso(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0));
  return d.toISOString();
}

/**
 * One object per company (org:<orgId>). Counts tool usage per monthly period.
 * Durable Object single-threading makes check+increment atomic for concurrent calls.
 */
export class CompanyUsage extends DurableObject {
  private async read<T>(key: string): Promise<T | undefined> {
    return (await this.ctx.storage.get(key)) as T | undefined;
  }

  private async assertOwner(orgId: string): Promise<void> {
    const stored = await this.read<string>("orgId");
    if (!stored) {
      await this.ctx.storage.put("orgId", orgId);
      return;
    }
    if (stored !== orgId) throw new Error("TENANT_MISMATCH");
  }

  async checkAndConsume(input: { orgId: string; limit: number; cost?: number; nowIso?: string }): Promise<CompanyUsageResult> {
    await this.assertOwner(input.orgId);
    const now = input.nowIso ? new Date(input.nowIso) : new Date();
    const periodKey = currentPeriodKey(now);
    const resetAt = nextMonthResetIso(now);
    const storedPeriod = await this.read<string>("periodKey");
    let count = (await this.read<number>("count")) ?? 0;
    if (storedPeriod !== periodKey) {
      count = 0;
      await this.ctx.storage.put("periodKey", periodKey);
      await this.ctx.storage.put("count", 0);
    }
    const cost = Math.max(1, Math.floor(input.cost ?? 1));
    const limit = Math.max(0, Math.floor(input.limit));
    const allowed = count + cost <= limit;
    if (allowed) {
      count += cost;
      await this.ctx.storage.put("count", count);
      await this.ctx.storage.put("periodKey", periodKey);
    }
    return { allowed, count, limit, remaining: Math.max(0, limit - count), periodKey, resetAt };
  }

  async getUsage(input: { orgId: string; limit: number; nowIso?: string }): Promise<CompanyUsageResult> {
    await this.assertOwner(input.orgId);
    const now = input.nowIso ? new Date(input.nowIso) : new Date();
    const periodKey = currentPeriodKey(now);
    const resetAt = nextMonthResetIso(now);
    const storedPeriod = await this.read<string>("periodKey");
    let count = (await this.read<number>("count")) ?? 0;
    if (storedPeriod !== periodKey) {
      count = 0;
    }
    const limit = Math.max(0, Math.floor(input.limit));
    return { allowed: count < limit, count, limit, remaining: Math.max(0, limit - count), periodKey, resetAt };
  }
}
