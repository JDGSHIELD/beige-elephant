import Anthropic from "@anthropic-ai/sdk";

export function claude() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set in the Convex dashboard.");
  return new Anthropic({ apiKey, maxRetries: 3 });
}

export const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5";

export function textOf(content: Anthropic.ContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

/** Pull the first {...} JSON object out of a model reply. */
export function parseJsonObject<T>(text: string): T | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
