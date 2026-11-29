import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type Anthropic from "@anthropic-ai/sdk";
import { claude, MODEL, textOf, parseJsonObject } from "./lib/ai";
import { interviewerSystem, SYNOPSIS_SYSTEM, MAX_GUEST_ANSWERS } from "./lib/prompts";

type Msg = { role: "host" | "guest"; text: string };

function toClaudeMessages(messages: Msg[]): Anthropic.MessageParam[] {
  // The API wants the conversation to start with a user turn.
  const out: Anthropic.MessageParam[] = [
    { role: "user", content: "(The guest has opened the interview link.)" },
  ];
  for (const m of messages) {
    out.push({ role: m.role === "host" ? "assistant" : "user", content: m.text });
  }
  return out;
}

export const reply = internalAction({
  args: { memberId: v.id("members") },
  handler: async (ctx, { memberId }) => {
    const t = await ctx.runQuery(internal.members.transcript, { memberId });
    if (!t) return;
    const answers = t.messages.filter((m) => m.role === "guest").length;
    try {
      const res = await claude().messages.create({
        model: MODEL,
        max_tokens: 400,
        system: interviewerSystem(t.name, answers),
        messages: toClaudeMessages(t.messages),
      });
      let text = textOf(res.content);
      const done = text.includes("[[DONE]]") || answers >= MAX_GUEST_ANSWERS;
      text = text.replace("[[DONE]]", "").trim();
      if (!text) throw new Error("empty reply");
      await ctx.runMutation(internal.members.saveHostReply, { memberId, text, done });
    } catch (err) {
      console.error("interview reply failed", err);
      await ctx.runMutation(internal.members.hostFailed, { memberId });
    }
  },
});

export const summarize = internalAction({
  args: { memberId: v.id("members") },
  handler: async (ctx, { memberId }) => {
    const t = await ctx.runQuery(internal.members.transcript, { memberId });
    if (!t) return;
    const transcript = t.messages
      .map((m) => `${m.role === "host" ? "Interviewer" : t.name}: ${m.text}`)
      .join("\n\n");
    try {
      const res = await claude().messages.create({
        model: MODEL,
        max_tokens: 1200,
        system: SYNOPSIS_SYSTEM,
        messages: [{ role: "user", content: `Guest's first name: ${t.name}\n\nInterview:\n\n${transcript}` }],
      });
      const parsed = parseJsonObject<{ synopsis?: string; giftHints?: string }>(textOf(res.content));
      if (!parsed?.synopsis) throw new Error("could not parse synopsis");
      await ctx.runMutation(internal.members.saveSynopsis, {
        memberId,
        synopsis: parsed.synopsis.trim(),
        giftHints: (parsed.giftHints ?? "").trim(),
      });
    } catch (err) {
      console.error("summarize failed", err);
      await ctx.runMutation(internal.members.summarizeFailed, { memberId });
    }
  },
});
