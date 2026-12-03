import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import type Anthropic from "@anthropic-ai/sdk";
import { claude, MODEL } from "./lib/ai";
import { giftSystem } from "./lib/prompts";
import { giftItem } from "./schema";

export const context = internalQuery({
  args: { giftListId: v.id("giftLists") },
  handler: async (ctx, { giftListId }) => {
    const list = await ctx.db.get(giftListId);
    if (!list) return null;
    const recipient = (await ctx.db.get(list.recipientId))!;
    const group = (await ctx.db.get(recipient.groupId))!;
    return {
      name: recipient.name,
      synopsis: recipient.synopsis ?? "",
      giftHints: recipient.giftHints ?? "",
      budgetMin: group.budgetMin,
      budgetMax: group.budgetMax,
    };
  },
});

export const save = internalMutation({
  args: {
    giftListId: v.id("giftLists"),
    status: v.union(v.literal("ready"), v.literal("error")),
    items: v.array(giftItem),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { giftListId, ...rest }) => {
    await ctx.db.patch(giftListId, rest);
  },
});

const submitTool: Anthropic.Tool = {
  name: "submit_gifts",
  description: "Submit the final list of gift recommendations.",
  input_schema: {
    type: "object",
    properties: {
      gifts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "Exact product: maker + product name" },
            priceUsd: { type: "number", description: "Typical current price in USD" },
            why: { type: "string", description: "One sentence tied to the brief, plus what makes the maker interesting" },
            url: { type: "string", description: "Product page URL you found" },
            store: { type: "string", description: "Maker or independent shop name" },
          },
          required: ["name", "priceUsd", "why"],
        },
      },
    },
    required: ["gifts"],
  },
};

type RawGift = { name?: unknown; priceUsd?: unknown; why?: unknown; url?: unknown; store?: unknown };

function clean(raw: RawGift[]) {
  return raw
    .filter((g) => typeof g.name === "string" && typeof g.why === "string")
    .map((g) => {
      const url = typeof g.url === "string" && /^https?:\/\//.test(g.url) ? g.url : undefined;
      return {
        name: String(g.name).slice(0, 200),
        priceUsd: Math.max(0, Math.round(Number(g.priceUsd) || 0)),
        why: String(g.why).slice(0, 400),
        url,
        store: typeof g.store === "string" ? g.store.slice(0, 80) : undefined,
      };
    })
    .filter((g) => g.priceUsd > 0)
    .sort((a, b) => a.priceUsd - b.priceUsd)
    .slice(0, 10);
}

export const generate = internalAction({
  args: { giftListId: v.id("giftLists") },
  handler: async (ctx, { giftListId }) => {
    const c = await ctx.runQuery(internal.gifts.context, { giftListId });
    if (!c) return;
    const client = claude();
    const messages: Anthropic.MessageParam[] = [
      {
        role: "user",
        content: `Brief for ${c.name}:\n\n${c.synopsis}\n\nGift clues:\n${c.giftHints || "(none)"}`,
      },
    ];

    try {
      for (let turn = 0; turn < 6; turn++) {
        const lastTry = turn === 5;
        const res = await client.messages.create({
          model: MODEL,
          max_tokens: 4000,
          system: giftSystem(c.budgetMin, c.budgetMax),
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 12 }, submitTool],
          tool_choice: lastTry ? { type: "tool", name: "submit_gifts" } : { type: "auto" },
          messages,
        });

        const submit = res.content.find(
          (b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === "submit_gifts",
        );
        if (submit) {
          const items = clean(((submit.input as { gifts?: RawGift[] }).gifts ?? []) as RawGift[]);
          if (!items.length) throw new Error("no usable gifts");
          await ctx.runMutation(internal.gifts.save, { giftListId, status: "ready", items });
          return;
        }

        messages.push({ role: "assistant", content: res.content });
        if (res.stop_reason !== "pause_turn") {
          messages.push({ role: "user", content: "Please call submit_gifts now with your final picks." });
        }
      }
      throw new Error("model never submitted gifts");
    } catch (err) {
      console.error("gift generation failed", err);
      await ctx.runMutation(internal.gifts.save, {
        giftListId,
        status: "error",
        items: [],
        note: "We couldn't load gift ideas this time. The summary above is the best guide.",
      });
    }
  },
});
