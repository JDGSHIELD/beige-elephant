import { v, ConvexError } from "convex/values";
import { mutation, query } from "./_generated/server";
import { newToken } from "./lib/tokens";
import { SAMPLE_PROFILES } from "./lib/sampleProfiles";
import { matchEmail } from "./lib/emails";

const DEMO_PEOPLE = ["Aunt Rose", "Cousin Dev", "Maya"];

// One tap: a demo group with three sample people who are already "Ready",
// plus you, who can do the real interview or skip it with a sample profile.
export const start = mutation({
  args: { yourName: v.optional(v.string()) },
  handler: async (ctx, { yourName }) => {
    const me = (yourName ?? "").trim().slice(0, 60) || "You";
    const organizerToken = newToken();
    const groupId = await ctx.db.insert("groups", {
      name: "Demo Family Exchange",
      budgetMin: 25,
      budgetMax: 50,
      exchangeDate: "Dec 24",
      organizerToken,
      status: "collecting",
      demo: true,
    });
    for (const [i, name] of DEMO_PEOPLE.entries()) {
      const s = SAMPLE_PROFILES[i];
      await ctx.db.insert("members", {
        groupId,
        name,
        token: newToken(),
        status: "approved",
        synopsis: s.synopsis.replaceAll("{name}", name),
        giftHints: s.giftHints,
      });
    }
    await ctx.db.insert("members", { groupId, name: me, token: newToken(), status: "invited" });
    return organizerToken;
  },
});

// Demo groups only: skip the interview and use a sample profile.
export const useSampleProfile = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const m = await ctx.db
      .query("members")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (!m) throw new ConvexError("This link isn't valid.");
    const group = (await ctx.db.get(m.groupId))!;
    if (!group.demo) throw new ConvexError("Only available in demo groups.");
    if (group.status !== "collecting") return;
    const s = SAMPLE_PROFILES[5];
    await ctx.db.patch(m._id, {
      status: "approved",
      hostTyping: false,
      hostError: false,
      synopsis: s.synopsis.replaceAll("{name}", m.name),
      giftHints: s.giftHints,
    });
  },
});

// The email this person would get after the draw, rendered from live data.
export const email = query({
  args: { token: v.string(), origin: v.string() },
  handler: async (ctx, { token, origin }) => {
    const m = await ctx.db
      .query("members")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (!m) return null;
    const group = (await ctx.db.get(m.groupId))!;
    if (group.status !== "drawn" || !m.recipientId) return { state: "notDrawn" as const };
    const recipient = (await ctx.db.get(m.recipientId))!;
    const list = await ctx.db
      .query("giftLists")
      .withIndex("by_giver", (q) => q.eq("giverId", m._id))
      .first();
    if (!list || list.status === "working") return { state: "working" as const };
    const safeOrigin = /^https?:\/\/[^\s"<>]+$/.test(origin) ? origin.replace(/\/$/, "") : "";
    const e = matchEmail({
      giverName: m.name,
      recipientName: recipient.name,
      groupName: group.name,
      budgetMin: group.budgetMin,
      budgetMax: group.budgetMax,
      exchangeDate: group.exchangeDate,
      synopsis: recipient.synopsis ?? "",
      giftHints: recipient.giftHints,
      gifts: list.items,
      link: `${safeOrigin}/m/${m.token}`,
    });
    return { state: "ready" as const, giver: m.name, subject: e.subject, html: e.html };
  },
});
