import { describe, expect, it } from "vitest";
import { createSql } from "../src/db/client";

describe("Neon connection handling", () => {
  it("fails clearly when NEON_URL is missing, without revealing a value", () => {
    expect(() => createSql({ NEON_URL: undefined })).toThrow(/NEON_URL is not set/);
    expect(() => createSql({ NEON_URL: "" })).toThrow(/NEON_URL is not set/);
  });
});
