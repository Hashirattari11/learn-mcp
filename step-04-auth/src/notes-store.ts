import { z } from "zod";
import { tenantKey, type TenantContext } from "./tenant";

export const NOTE_TAGS = [
  "customer",
  "follow_up",
  "sales",
  "inventory",
  "other",
] as const;

export type NoteTag = (typeof NOTE_TAGS)[number];

export const noteSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  tag: z.enum([...NOTE_TAGS]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Note = z.infer<typeof noteSchema>;

export const NOTE_ID_PATTERN =
  /^note_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function notePrefix(ctx: TenantContext): string {
  return `${tenantKey(ctx, "note")}:`;
}

export function noteKey(ctx: TenantContext, id: string): string {
  return `${notePrefix(ctx)}${id}`;
}

export function newNoteId(): string {
  return `note_${crypto.randomUUID()}`;
}

function isNote(value: unknown): value is Note {
  return noteSchema.safeParse(value).success;
}

export async function readNote(
  ctx: TenantContext,
  kv: KVNamespace,
  id: string,
): Promise<Note | null> {
  const raw = await kv.get(noteKey(ctx, id));
  if (raw === null) return null;
  const parsed: unknown = JSON.parse(raw);
  return isNote(parsed) ? parsed : null;
}

export async function writeNote(
  ctx: TenantContext,
  kv: KVNamespace,
  note: Note,
): Promise<void> {
  await kv.put(noteKey(ctx, note.id), JSON.stringify(note));
}

export async function deleteNote(
  ctx: TenantContext,
  kv: KVNamespace,
  id: string,
): Promise<void> {
  await kv.delete(noteKey(ctx, id));
}

export interface NoteList {
  notes: Note[];
  truncated: boolean;
}

export async function listNotes(
  ctx: TenantContext,
  kv: KVNamespace,
  tag: NoteTag | undefined,
  limit: number,
): Promise<NoteList> {
  const matches: Note[] = [];
  const prefix = notePrefix(ctx);
  let cursor: string | undefined;

  do {
    const page = await kv.list({ prefix, cursor, limit: 100 });
    for (const key of page.keys) {
      const note = await readNote(ctx, kv, key.name.slice(prefix.length));
      if (note !== null && (tag === undefined || note.tag === tag)) {
        matches.push(note);
      }
      if (matches.length >= limit) {
        return { notes: newestFirst(matches).slice(0, limit), truncated: true };
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor !== undefined);

  return { notes: newestFirst(matches), truncated: false };
}

function newestFirst(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
