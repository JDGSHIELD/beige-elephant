import { v, ConvexError } from "convex/values";
import {
  mutation,
  query,
  internalQuery,
  internalMutation,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { openingLine, MAX_GUEST_ANSWERS } from "./lib/prompts";

const MAX_ANSWER_CHARS = 3000;

async function memberByToken(ctx: QueryCtx, token: string) {
  const member = await ctx.db
    .query("members")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();
  if (!member) throw new ConvexError("This link isn't valid. Ask your organizer for a new one.");
  return member;
}

// Everything one person is allowed to see, keyed by their private link.
export const view = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const member = await ctx.db
      .query("members")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (!member) return null;
    const group = (await ctx.db.get(member.groupId))!;
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_member", (q) => q.eq("memberId", member._id))
      .collect();

    let giving = null;
    if (group.status === "drawn" && member.recipientId) {
      const recipient = await ctx.db.get(member.recipientId);
      const list = await ctx.db
        .query("giftLists")
        .withIndex("by_giver", (q) => q.eq("giverId", member._id))
        .first();
      if (recipient) {
        giving = {
          name: recipient.name,
          synopsis: recipient.synopsis ?? "",
          giftHints: recipient.giftHints ?? "",
          gifts: list ? { status: list.status, items: list.items, note: list.note } : null,
        };
      }
    }

    return {
      name: member.name,
      status: member.status,
      hostTyping: member.hostTyping ?? false,
      hostError: member.hostError ?? false,
      synopsis: member.synopsis ?? "",
      giftHints: member.giftHints ?? "",
      group: {
        name: group.name,
        budgetMin: group.budgetMin,
        budgetMax: group.budgetMax,
        exchangeDate: group.exchangeDate,
        status: group.status,
        demo: group.demo ?? false,
      },
      messages: await Promise.all(
        messages.map(async (m) => ({
          _id: m._id,
          role: m.role,
          text: m.text,
          audioUrl: m.audioId ? await ctx.storage.getUrl(m.audioId) : null,
        })),
      ),
      // True when the server has an AI voice configured; otherwise the page uses the browser's voice.
      aiVoice: !!process.env.ELEVENLABS_API_KEY,
      answersLeft: Math.max(0, MAX_GUEST_ANSWERS - messages.filter((m) => m.role === "guest").length),
      giving,
    };
  },
});

export const startInterview = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const member = await memberByToken(ctx, token);
    if (member.status !== "invited") return;
    const group = (await ctx.db.get(member.groupId))!;
    const openingId = await ctx.db.insert("messages", {
      memberId: member._id,
      role: "host",
      text: openingLine(member.name, group.name),
    });
    await ctx.scheduler.runAfter(0, internal.voice.prepare, { messageId: openingId });
    await ctx.db.patch(member._id, { status: "interviewing" });
  },
});

export const sendAnswer = mutation({
  args: { token: v.string(), text: v.string() },
  handler: async (ctx, { token, text }) => {
    const member = await memberByToken(ctx, token);
    if (member.status !== "interviewing") throw new ConvexError("The interview isn't open.");
    if (member.hostError) throw new ConvexError("Tap \"Try again\" first.");
    if (member.hostTyping) throw new ConvexError("One moment — still thinking about your last answer.");
    const answer = text.trim().slice(0, MAX_ANSWER_CHARS);
    if (!answer) return;
    await ctx.db.insert("messages", { memberId: member._id, role: "guest", text: answer });
    await ctx.db.patch(member._id, { hostTyping: true, hostError: false });
    await ctx.scheduler.runAfter(0, internal.interview.reply, { memberId: member._id });
  },
});

export const retryReply = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const member = await memberByToken(ctx, token);
    if (member.status !== "interviewing" || member.hostTyping || !member.hostError) return;
    await ctx.db.patch(member._id, { hostTyping: true, hostError: false });
    await ctx.scheduler.runAfter(0, internal.interview.reply, { memberId: member._id });
  },
});

// Let someone finish early and go straight to their summary.
export const finishEarly = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const member = await memberByToken(ctx, token);
    if (member.status !== "interviewing" || member.hostTyping) return;
    const answers = await ctx.db
      .query("messages")
      .withIndex("by_member", (q) => q.eq("memberId", member._id))
      .filter((q) => q.eq(q.field("role"), "guest"))
      .collect();
    if (answers.length < 2) throw new ConvexError("Answer at least two questions first.");
    await ctx.db.patch(member._id, { status: "summarizing" });
    await ctx.scheduler.runAfter(0, internal.interview.summarize, { memberId: member._id });
  },
});

export const startOver = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const member = await memberByToken(ctx, token);
    const group = (await ctx.db.get(member.groupId))!;
    if (group.status === "drawn") throw new ConvexError("Names were already drawn.");
    if (member.hostTyping || member.status === "summarizing") return;
    const msgs = await ctx.db
      .query("messages")
      .withIndex("by_member", (q) => q.eq("memberId", member._id))
      .collect();
    for (const m of msgs) {
      if (m.audioId) await ctx.storage.delete(m.audioId);
      await ctx.db.delete(m._id);
    }
    await ctx.db.patch(member._id, {
      status: "invited",
      synopsis: undefined,
      giftHints: undefined,
    });
  },
});

export const approveSynopsis = mutation({
  args: { token: v.string(), synopsis: v.string(), giftHints: v.string() },
  handler: async (ctx, args) => {
    const member = await memberByToken(ctx, args.token);
    const group = (await ctx.db.get(member.groupId))!;
    if (group.status === "drawn") throw new ConvexError("Names were already drawn.");
    if (member.status !== "review" && member.status !== "approved")
      throw new ConvexError("Finish the interview first.");
    const synopsis = args.synopsis.trim().slice(0, 2000);
    if (!synopsis) throw new ConvexError("The summary can't be empty.");
    await ctx.db.patch(member._id, {
      synopsis,
      giftHints: args.giftHints.trim().slice(0, 1500),
      status: "approved",
    });
  },
});

export const reopenSynopsis = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const member = await memberByToken(ctx, token);
    const group = (await ctx.db.get(member.groupId))!;
    if (group.status === "drawn") throw new ConvexError("Names were already drawn.");
    if (member.status === "approved") await ctx.db.patch(member._id, { status: "review" });
  },
});

export const retryGifts = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const member = await memberByToken(ctx, token);
    const list = await ctx.db
      .query("giftLists")
      .withIndex("by_giver", (q) => q.eq("giverId", member._id))
      .first();
    if (!list || list.status !== "error") return;
    await ctx.db.patch(list._id, { status: "working", note: undefined });
    await ctx.scheduler.runAfter(0, internal.gifts.generate, { giftListId: list._id });
  },
});

// ---- Internal helpers used by the AI actions ----

export const transcript = internalQuery({
  args: { memberId: v.id("members") },
  handler: async (ctx, { memberId }) => {
    const member = await ctx.db.get(memberId);
    if (!member) return null;
    const group = (await ctx.db.get(member.groupId))!;
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_member", (q) => q.eq("memberId", memberId))
      .collect();
    return {
      name: member.name,
      groupName: group.name,
      messages: messages.map((m) => ({ role: m.role, text: m.text })),
    };
  },
});

export const saveHostReply = internalMutation({
  args: { memberId: v.id("members"), text: v.string(), done: v.boolean() },
  handler: async (ctx, { memberId, text, done }) => {
    const member = await ctx.db.get(memberId);
    if (!member || member.status !== "interviewing") return;
    const messageId = await ctx.db.insert("messages", { memberId, role: "host", text });
    await ctx.scheduler.runAfter(0, internal.voice.prepare, { messageId });
    await ctx.db.patch(memberId, { hostTyping: false, hostError: false, ...(done ? { status: "summarizing" } : {}) });
    if (done) await ctx.scheduler.runAfter(0, internal.interview.summarize, { memberId });
  },
});

export const hostFailed = internalMutation({
  args: { memberId: v.id("members") },
  handler: async (ctx, { memberId }) => {
    // Keep their answer; the page shows a "Try again" button.
    await ctx.db.patch(memberId, { hostTyping: false, hostError: true });
  },
});

export const saveSynopsis = internalMutation({
  args: { memberId: v.id("members"), synopsis: v.string(), giftHints: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.memberId, {
      synopsis: args.synopsis,
      giftHints: args.giftHints,
      status: "review",
    });
  },
});

export const summarizeFailed = internalMutation({
  args: { memberId: v.id("members") },
  handler: async (ctx, { memberId }) => {
    // Fall back to an empty summary the guest can write themselves.
    await ctx.db.patch(memberId, { status: "review", synopsis: "", giftHints: "" });
  },
});

export const forVoice = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const member = await ctx.db
      .query("members")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    return member ? { status: member.status } : null;
  },
});

export const hostMessage = internalQuery({
  args: { messageId: v.id("messages") },
  handler: async (ctx, { messageId }) => {
    const m = await ctx.db.get(messageId);
    return m && m.role === "host" && !m.audioId ? { text: m.text } : null;
  },
});

export const attachAudio = internalMutation({
  args: { messageId: v.id("messages"), audioId: v.id("_storage") },
  handler: async (ctx, { messageId, audioId }) => {
    const m = await ctx.db.get(messageId);
    if (!m) return void (await ctx.storage.delete(audioId));
    await ctx.db.patch(messageId, { audioId });
  },
});
