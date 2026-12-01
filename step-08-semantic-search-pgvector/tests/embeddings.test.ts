import { describe, expect, it } from "vitest";
import { EMBEDDING_DIMENSIONS, embedText, embedTexts, splitIntoPassages, toVectorLiteral } from "../src/embeddings";

describe("embeddings", () => {
  it("test embedder returns deterministic 1024-dim vectors", async () => {
    const a = await embedText("discount for new customer", { TEST_EMBEDDER: "1" });
    const b = await embedText("discount for new customer", { TEST_EMBEDDER: "1" });
    expect(a).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(a).toEqual(b);
  });

  it("fails loudly on unexpected dimensions", () => {
    expect(() => toVectorLiteral([1, 2, 3])).toThrow(/1024/);
  });

  it("splits documents into one passage per non-empty line", () => {
    const passages = splitIntoPassages("1. First rule\n\n2. Second rule\n");
    expect(passages).toEqual([
      { line: 1, content: "1. First rule" },
      { line: 3, content: "2. Second rule" },
    ]);
  });

  it("embeds multiple texts", async () => {
    const vecs = await embedTexts(["a", "b"], { TEST_EMBEDDER: "1" });
    expect(vecs).toHaveLength(2);
    expect(vecs[0]).toHaveLength(EMBEDDING_DIMENSIONS);
  });
});
