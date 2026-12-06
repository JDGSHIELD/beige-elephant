import { describe, expect, it } from "vitest";
import { OPENING_QUESTIONS, openingLine } from "../convex/lib/prompts";

describe("opening line", () => {
  it("starts with a concrete question, not a broad one", () => {
    for (let i = 0; i < OPENING_QUESTIONS.length; i++) {
      const line = openingLine("Ann", "The Smiths", i / OPENING_QUESTIONS.length);
      expect(line).toContain(OPENING_QUESTIONS[i]);
      expect(line).not.toMatch(/how has this past year/i);
    }
  });
  it("handles pick = 1 without going out of range", () => {
    expect(openingLine("Ann", "G", 1)).toContain(OPENING_QUESTIONS[0]);
  });
});
