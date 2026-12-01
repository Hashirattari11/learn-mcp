import { describe, expect, it } from "vitest";
import cases from "../evals/retrieval.json";
import { COMPANY_POLICIES } from "../src/policy-data";
import { embedText, embedTexts, splitIntoPassages, SIMILARITY_THRESHOLD } from "../src/embeddings";

type EvalCase = {
  id: string;
  orgId: string;
  question: string;
  expected: { documentId: string; line: number } | { abstain: true };
};

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

describe("retrieval eval (test embedder)", () => {
  it("meets found-in-top-three and abstention targets", async () => {
    const env = { TEST_EMBEDDER: "1" } as any;
    const index = new Map<string, Array<{ documentId: string; line: number; embedding: number[] }>>();
    for (const company of COMPANY_POLICIES) {
      const entries: Array<{ documentId: string; line: number; embedding: number[] }> = [];
      for (const doc of company.documents) {
        const passages = splitIntoPassages(doc.content);
        const embeddings = await embedTexts(passages.map((p) => p.content), env);
        passages.forEach((p, i) => entries.push({ documentId: doc.documentId, line: p.line, embedding: embeddings[i] }));
      }
      index.set(company.orgId, entries);
    }

    let found = 0; let answerable = 0; let abstainOk = 0; let abstainTotal = 0;
    for (const c of cases as EvalCase[]) {
      const entries = index.get(c.orgId)!;
      const q = await embedText(c.question, env);
      const ranked = entries.map((e) => ({ ...e, similarity: cosine(q, e.embedding) })).sort((a, b) => b.similarity - a.similarity);
      const top3 = ranked.slice(0, 3).filter((r) => r.similarity >= SIMILARITY_THRESHOLD);
      if ("abstain" in c.expected) {
        abstainTotal++;
        if (top3.length === 0) abstainOk++;
      } else {
        answerable++;
        const expected = c.expected as { documentId: string; line: number };
        if (top3.some((r) => r.documentId === expected.documentId && r.line === expected.line)) found++;
      }
    }

    expect(found).toBe(answerable);
    expect(abstainOk).toBe(abstainTotal);
  });
});
