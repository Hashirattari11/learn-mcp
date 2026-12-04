export const EMBEDDING_MODEL = "@cf/baai/bge-m3";
export const EMBEDDING_DIMENSIONS = 1024;
const DEFAULT_SIMILARITY_THRESHOLD = 0.3;

export function similarityThreshold(env?: Record<string, unknown>): number {
  const raw = env?.SIMILARITY_THRESHOLD;
  if (raw !== undefined && raw !== null && raw !== "") {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0 && n <= 1) return n;
  }
  return DEFAULT_SIMILARITY_THRESHOLD;
}

export const SIMILARITY_THRESHOLD = DEFAULT_SIMILARITY_THRESHOLD;

export interface EmbeddingEnv {
  AI?: { run: (model: string, input: unknown) => Promise<unknown> };
  TEST_EMBEDDER?: string;
  EMBEDDER?: string;
}

/** Deterministic test embedder for unit tests and CI. Not semantically meaningful, but stable. */
export function testEmbed(text: string, dimensions = EMBEDDING_DIMENSIONS): number[] {
  const v = new Array<number>(dimensions).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0);
  for (const token of tokens) {
    let h = 2166136261;
    for (let i = 0; i < token.length; i++) {
      h ^= token.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dimensions;
    const sign = (Math.abs(h >>> 1) % 2) === 0 ? 1 : -1;
    v[idx] += sign;
  }
  // Add a small char-ngram signal for short/overlapping text.
  const normalized = text.toLowerCase();
  for (let i = 0; i < normalized.length - 2; i++) {
    const gram = normalized.slice(i, i + 3);
    let h = 1;
    for (let j = 0; j < gram.length; j++) h = (h * 31 + gram.charCodeAt(j)) | 0;
    const idx = Math.abs(h) % dimensions;
    v[idx] += 0.25;
  }
  return normalize(v);
}

function normalize(v: number[]): number[] {
  let norm = 0;
  for (const x of v) norm += x * x;
  norm = Math.sqrt(norm);
  if (norm === 0) return v;
  return v.map((x) => x / norm);
}

function isTestEmbedder(env: EmbeddingEnv): boolean {
  const v = (env.TEST_EMBEDDER ?? env.EMBEDDER ?? "").toLowerCase();
  return v === "1" || v === "true" || v === "test";
}

function assertDimensions(vector: unknown, index: number): number[] {
  if (!Array.isArray(vector)) {
    throw new Error(`Embedding ${index} is not an array`);
  }
  if (vector.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Embedding ${index} has ${vector.length} dimensions; expected ${EMBEDDING_DIMENSIONS}`,
    );
  }
  for (let i = 0; i < vector.length; i++) {
    const n = vector[i];
    if (typeof n !== "number" || !Number.isFinite(n)) {
      throw new Error(`Embedding ${index} contains a non-finite value at ${i}`);
    }
  }
  return vector as number[];
}

function extractVectors(result: unknown, count: number): number[][] {
  const r = result as any;
  const data = r?.data ?? r?.result?.data ?? r?.response;
  if (Array.isArray(data) && data.length === count && Array.isArray(data[0])) {
    return data.map((v: unknown, i: number) => assertDimensions(v, i));
  }
  // Some shapes return {shape,data} where data is flat or nested.
  if (Array.isArray(data) && data.length === count * EMBEDDING_DIMENSIONS && typeof data[0] === "number") {
    const vectors: number[][] = [];
    for (let i = 0; i < count; i++) {
      vectors.push(assertDimensions(data.slice(i * EMBEDDING_DIMENSIONS, (i + 1) * EMBEDDING_DIMENSIONS), i));
    }
    return vectors;
  }
  throw new Error("Unexpected embedding response shape from Workers AI");
}

async function embedTextsViaRest(texts: string[], env: Record<string, unknown>): Promise<number[][] | null> {
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID ?? env.CF_ACCOUNT_ID ?? "");
  const token = String(env.CLOUDFLARE_API_TOKEN ?? env.CF_API_TOKEN ?? env.AI_API_TOKEN ?? "");
  if (!accountId || !token) return null;
  const resp = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${EMBEDDING_MODEL}`, {
    method: "POST",
    headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: texts }),
  });
  const json = await resp.json() as any;
  if (!resp.ok || json?.success === false) {
    throw new Error(`Workers AI REST embedding failed: ${resp.status} ${JSON.stringify(json?.errors ?? json?.error ?? "")}`);
  }
  return extractVectors(json?.result ?? json, texts.length);
}

export async function embedTexts(texts: string[], env: EmbeddingEnv): Promise<number[][]> {
  if (texts.length === 0) return [];
  if (isTestEmbedder(env)) {
    return texts.map((t) => assertDimensions(testEmbed(t), 0));
  }
  if (env.AI && typeof env.AI.run === "function") {
    const result = await env.AI.run(EMBEDDING_MODEL, { text: texts });
    const vectors = extractVectors(result, texts.length);
    return vectors.map((v, i) => assertDimensions(v, i));
  }
  const rest = await embedTextsViaRest(texts, env as unknown as Record<string, unknown>);
  if (rest) return rest.map((v, i) => assertDimensions(v, i));
  throw new Error("AI binding is not configured. Set the Workers AI binding, CLOUDFLARE_ACCOUNT_ID+CLOUDFLARE_API_TOKEN, or TEST_EMBEDDER=1.");
}

export async function embedText(text: string, env: EmbeddingEnv): Promise<number[]> {
  const [vector] = await embedTexts([text], env);
  return vector;
}

export function toVectorLiteral(vector: number[]): string {
  if (vector.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(`Vector must have ${EMBEDDING_DIMENSIONS} dimensions`);
  }
  return `[${vector.map((n) => (Object.is(n, -0) ? 0 : n)).join(",")}]`;
}

/** Split a policy document into one passage per rule/line. */
export function splitIntoPassages(content: string): Array<{ line: number; content: string }> {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const passages: Array<{ line: number; content: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i].trim();
    if (!text) continue;
    passages.push({ line: i + 1, content: text });
  }
  if (passages.length === 0) {
    throw new Error("Document has no passages");
  }
  return passages;
}
