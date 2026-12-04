import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { COMPANY_POLICIES } from "../src/policy-data";
import { embedText, embedTexts, splitIntoPassages, similarityThreshold } from "../src/embeddings";

interface EvalCase {
  id: string;
  orgId: string;
  question: string;
  expected: { documentId: string; line: number } | { abstain: true };
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

export async function runRetrievalEval(env: Record<string, unknown> = process.env as any) {
  const hasRealAi = !!(env.AI || (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN));
  if (!env.TEST_EMBEDDER && !env.EMBEDDER && !hasRealAi) {
    (env as any).TEST_EMBEDDER = "1";
  }
  const evalPath = join(process.cwd(), "evals", "retrieval.json");
  const raw = readFileSync(evalPath, "utf8").replace(/^\uFEFF/, "");
  const cases = JSON.parse(raw) as EvalCase[];

  const threshold = similarityThreshold(env);
  const index = new Map<string, Array<{ documentId: string; title: string; line: number; content: string; embedding: number[] }>>();
  for (const company of COMPANY_POLICIES) {
    const entries: Array<{ documentId: string; title: string; line: number; content: string; embedding: number[] }> = [];
    for (const doc of company.documents) {
      const passages = splitIntoPassages(doc.content);
      const embeddings = await embedTexts(passages.map((p) => p.content), env as any);
      passages.forEach((p, i) => entries.push({ documentId: doc.documentId, title: doc.title, line: p.line, content: p.content, embedding: embeddings[i] }));
    }
    index.set(company.orgId, entries);
  }

  let foundInTop3 = 0;
  let answerableTotal = 0;
  let abstainCorrect = 0;
  let abstainTotal = 0;
  const failures: string[] = [];

  for (const c of cases) {
    const entries = index.get(c.orgId);
    if (!entries) { failures.push(`${c.id}: unknown org ${c.orgId}`); continue; }
    const q = await embedText(c.question, env as any);
    const ranked = entries.map((e) => ({ ...e, similarity: cosine(q, e.embedding) })).sort((a, b) => b.similarity - a.similarity);
    const top3 = ranked.slice(0, 3).filter((r) => r.similarity >= threshold);
    const abstained = top3.length === 0;

    if ("abstain" in c.expected) {
      abstainTotal++;
      if (abstained) abstainCorrect++;
      else failures.push(`${c.id}: expected abstain, got top=${top3[0]?.documentId}:${top3[0]?.line} sim=${top3[0]?.similarity.toFixed(3)}`);
    } else {
      answerableTotal++;
      const hit = top3.find((r) => r.documentId === c.expected.documentId && r.line === c.expected.line);
      if (hit) foundInTop3++;
      else {
        const topDesc = ranked.slice(0, 3).map((r) => `${r.documentId}:${r.line}(${r.similarity.toFixed(3)})`).join(", ");
        failures.push(`${c.id}: expected ${c.expected.documentId}:${c.expected.line}, got [${topDesc}]`);
      }
    }
  }

  const foundRate = answerableTotal ? foundInTop3 / answerableTotal : 1;
  const abstainRate = abstainTotal ? abstainCorrect / abstainTotal : 1;
  return { cases: cases.length, foundInTop3, answerableTotal, foundRate, abstainCorrect, abstainTotal, abstainRate, threshold, failures };
}

async function main() {
  const r = await runRetrievalEval(process.env as any);
  console.log(`Retrieval eval (${r.cases} cases)`);
  console.log(`  found_in_top3: ${r.foundInTop3}/${r.answerableTotal} (${(r.foundRate * 100).toFixed(1)}%)`);
  console.log(`  abstentions:   ${r.abstainCorrect}/${r.abstainTotal} (${(r.abstainRate * 100).toFixed(1)}%)`);
  console.log(`  threshold:     ${r.threshold}`);
  if (r.failures.length) {
    console.log("Failures:");
    for (const f of r.failures) console.log(`  - ${f}`);
  }
  if (r.foundInTop3 !== r.answerableTotal || r.abstainCorrect !== r.abstainTotal) process.exit(1);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main().catch((e) => { console.error(e); process.exit(1); });
