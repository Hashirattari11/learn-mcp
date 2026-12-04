import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { getTenantClient, forTenant, type DbEnv, type Queryable } from "./db/pg-client";
import { embedText, embedTexts, splitIntoPassages, toVectorLiteral, similarityThreshold } from "./embeddings";
import { isAdmin, type TenantContext } from "./tenant";
import { checkWriteLimit, rateLimitError } from "./draft-tools";

type ToolResponse = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(summary: string, data: Record<string, unknown>): ToolResponse {
  const payload = data.result !== undefined ? data.result : data;
  const detail = JSON.stringify(payload, null, 2);
  const text = detail && detail !== "{}" && detail !== "[]" ? `${summary}\n${detail}` : summary;
  return { content: [{ type: "text", text }], structuredContent: data };
}

function fail(message: string): ToolResponse {
  return { content: [{ type: "text", text: message }], isError: true };
}

function errorText(error: unknown): ToolResponse {
  const code = error instanceof Error ? error.message : String(error);
  if (code.includes("EMBEDDING_DIMENSIONS") || code.includes("dimensions")) {
    return fail("Embedding generation failed: unexpected vector dimensions.");
  }
  if (code === "DOCUMENT_TOO_LARGE") {
    return fail("Document is too large. Split it into smaller documents and try again.");
  }
  if (code === "NO_PASSAGES") {
    return fail("Document has no passages. Provide at least one non-empty rule line.");
  }
  return fail("The request could not be completed. Check the tool arguments and try again.");
}

function withTenant(env: DbEnv, ctx: TenantContext) {
  return async <T>(fn: (tx: Queryable) => Promise<T>): Promise<T> => {
    const client = await getTenantClient(env, ctx.tier);
    return forTenant(client, ctx.orgId, fn);
  };
}

const MAX_DOCUMENT_CHARS = 20_000;
const MAX_PASSAGES = 100;

export function registerSearchTools(
  server: McpServer,
  ctx: TenantContext,
  env: DbEnv,
): void {
  const run = withTenant(env, ctx);

  server.registerTool(
    "search_sales_policy",
    {
      title: "Search sales policy by meaning",
      description:
        "Search your company's sales policy documents by meaning. Returns up to three relevant passages with document, line, and similarity. If nothing is close enough, it abstains and tells you the policies do not cover the question. Cite the returned document and line when using a passage. Read-only; never changes data.",
      inputSchema: {
        question: z.string().min(3).max(500).describe("The policy question in the user's own words."),
        limit: z.number().int().min(1).max(3).default(3).describe("Maximum passages to return (1-3)."),
      },
      outputSchema: {
        result: z.object({
          abstained: z.boolean(),
          message: z.string().optional(),
          passages: z.array(z.object({
            documentId: z.string(),
            title: z.string(),
            line: z.number().int(),
            content: z.string(),
            similarity: z.number(),
          })),
        }),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ question, limit }) => {
      try {
        const embedding = await embedText(question, env);
        const vector = toVectorLiteral(embedding);
        const rows = await run((tx) =>
          tx.query(
            `SELECT p.document_id, d.title, p.line, p.content,
                    1 - (p.embedding <=> $2::vector) AS similarity
             FROM policy_passages p
             JOIN policy_documents d
               ON d.org_id = p.org_id AND d.document_id = p.document_id
             WHERE p.org_id = $1
             ORDER BY p.embedding <=> $2::vector
             LIMIT $3`,
            [ctx.orgId, vector, limit],
          ),
        );
        const threshold = similarityThreshold(env as unknown as Record<string, unknown>);
        const passages = (rows.rows as Array<Record<string, unknown>>)
          .map((r) => ({
            documentId: String(r.document_id),
            title: String(r.title),
            line: Number(r.line),
            content: String(r.content),
            similarity: Number(r.similarity),
          }))
          .filter((p) => Number.isFinite(p.similarity) && p.similarity >= threshold);

        if (passages.length === 0) {
          const result = {
            abstained: true,
            message: "No policy passage is close enough to this question. Say the company policies do not cover it, and do not guess.",
            passages: [],
          };
          return ok("Abstained: policies do not cover this question.", { result });
        }

        return ok(`Found ${passages.length} relevant passage(s).`, {
          result: { abstained: false, passages },
        });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  server.registerTool(
    "find_products",
    {
      title: "Find products by meaning",
      description:
        "Find products in your company catalog by meaning, using their descriptions. Returns the closest matching products with similarity. Read-only; never changes data.",
      inputSchema: {
        query: z.string().min(2).max(500).describe("What the user is looking for, in their own words."),
        limit: z.number().int().min(1).max(10).default(5).describe("Maximum products to return (1-10)."),
      },
      outputSchema: {
        result: z.array(z.object({
          productId: z.string(),
          name: z.string(),
          description: z.string().nullable(),
          listPrice: z.number(),
          similarity: z.number(),
        })),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ query, limit }) => {
      try {
        const embedding = await embedText(query, env);
        const vector = toVectorLiteral(embedding);
        const rows = await run((tx) =>
          tx.query(
            `SELECT product_id, name, description, list_price,
                    1 - (description_embedding <=> $2::vector) AS similarity
             FROM products
             WHERE org_id = $1 AND description_embedding IS NOT NULL
             ORDER BY description_embedding <=> $2::vector
             LIMIT $3`,
            [ctx.orgId, vector, limit],
          ),
        );
        const result = (rows.rows as Array<Record<string, unknown>>).map((r) => ({
          productId: String(r.product_id),
          name: String(r.name),
          description: r.description == null ? null : String(r.description),
          listPrice: Number(r.list_price),
          similarity: Number(r.similarity),
        }));
        return ok(`${result.length} product(s) found.`, { result });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  server.registerTool(
    "add_policy_document",
    {
      title: "Add or replace a policy document",
      description:
        "Admin only. Add a new policy document or replace an existing one for your company. The document is split into one passage per non-empty line/rule, embedded, and stored under tenant row-level security. Use search_sales_policy to verify retrieval after adding.",
      inputSchema: {
        documentId: z.string().min(1).max(100).regex(/^[a-zA-Z0-9._:-]+$/).describe("Stable document identifier."),
        title: z.string().min(1).max(200).describe("Human-readable document title."),
        content: z.string().min(1).max(MAX_DOCUMENT_CHARS).describe("Document content. One rule/passage per non-empty line."),
      },
      outputSchema: {
        result: z.object({
          documentId: z.string(),
          title: z.string(),
          passages: z.number().int(),
          replaced: z.boolean(),
        }),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ documentId, title, content }) => {
      if (!isAdmin(ctx)) {
        return fail("403 Forbidden: admin role required.");
      }
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);
      if (content.length > MAX_DOCUMENT_CHARS) {
        return fail("Document is too large. Split it into smaller documents and try again.");
      }
      try {
        const passages = splitIntoPassages(content);
        if (passages.length > MAX_PASSAGES) {
          return fail(`Document has too many passages (${passages.length}). Maximum is ${MAX_PASSAGES}.`);
        }
        const embeddings = await embedTexts(passages.map((p) => p.content), env);
        const result = await run(async (tx) => {
          const existing = await tx.query(
            `SELECT 1 FROM policy_documents WHERE org_id = $1 AND document_id = $2`,
            [ctx.orgId, documentId],
          );
          const replaced = (existing.rows?.length ?? 0) > 0;

          await tx.query(
            `DELETE FROM policy_passages WHERE org_id = $1 AND document_id = $2`,
            [ctx.orgId, documentId],
          );
          await tx.query(
            `INSERT INTO policy_documents (org_id, document_id, title, updated_at)
             VALUES ($1, $2, $3, now())
             ON CONFLICT (org_id, document_id)
             DO UPDATE SET title = EXCLUDED.title, updated_at = now()`,
            [ctx.orgId, documentId, title],
          );

          for (let i = 0; i < passages.length; i++) {
            const p = passages[i];
            await tx.query(
              `INSERT INTO policy_passages (org_id, document_id, line, content, embedding)
               VALUES ($1, $2, $3, $4, $5::vector)`,
              [ctx.orgId, documentId, p.line, p.content, toVectorLiteral(embeddings[i])],
            );
          }

          return { documentId, title, passages: passages.length, replaced };
        });

        return ok(
          `${result.replaced ? "Replaced" : "Added"} document ${result.documentId} with ${result.passages} passage(s).`,
          { result },
        );
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (msg === "Document has no passages") return fail("Document has no passages. Provide at least one non-empty rule line.");
        return errorText(error);
      }
    },
  );
}
