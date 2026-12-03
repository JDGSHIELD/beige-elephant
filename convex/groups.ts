import { v, ConvexError } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { newToken } from "./lib/tokens";
import { drawNames as draw } from "./lib/match";

const MAX_MEMBERS = 40;

async function groupByOrganizer(ctx: QueryCtx, organizerToken: string) {
  const group = await ctx.db
    .query("groups")
    .withIndex("by_organizerToken", (q) => q.eq("organizerToken", organizerToken))
    .unique();
  if (!group) throw new ConvexError("This organizer link isn't valid.");
  return group;
}

export const create = mutation({
  args: {
    name: v.string(),
    budgetMin: v.number(),
    budgetMax: v.number(),
    exchangeDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const name = args.name.trim().slice(0, 80);
    if (!name) throw new ConvexError("Give your group a name.");
    if (args.budgetMin < 0 || args.budgetMax < args.budgetMin || args.budgetMax > 10000)
      throw new ConvexError("Check the price range.");
    const organizerToken = newToken();
    await ctx.db.insert("groups", {
      name,
      budgetMin: Math.round(args.budgetMin),
      budgetMax: Math.round(args.budgetMax),
      exchangeDate: args.exchangeDate?.slice(0, 40) || undefined,
      organizerToken,
      status: "collecting",
    });
    return organizerToken;
  },
});

// Organizer sees who's done, never what anyone said.
export const organizerView = query({
  args: { organizerToken: v.string() },
  handler: async (ctx, { organizerToken }) => {
    const group = await ctx.db
      .query("groups")
      .withIndex("by_organizerToken", (q) => q.eq("organizerToken", organizerToken))
      .unique();
    if (!group) return null;
    const members = await ctx.db
      .query("members")
      .withIndex("by_group", (q) => q.eq("groupId", group._id))
      .collect();
    return {
      group: {
        name: group.name,
        budgetMin: group.budgetMin,
        budgetMax: group.budgetMax,
        exchangeDate: group.exchangeDate,
        status: group.status,
        demo: group.demo ?? false,
      },
      members: members.map((m) => ({
        _id: m._id,
        name: m.name,
        household: m.household,
        token: m.token,
        status: m.status,
      })),
    };
  },
});

export const addMember = mutation({
  args: { organizerToken: v.string(), name: v.string(), household: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const group = await groupByOrganizer(ctx, args.organizerToken);
    if (group.status !== "collecting") throw new ConvexError("Names were already drawn.");
    const name = args.name.trim().slice(0, 60);
    if (!name) throw new ConvexError("Enter a name.");
    const existing = await ctx.db
      .query("members")
      .withIndex("by_group", (q) => q.eq("groupId", group._id))
      .collect();
    if (existing.length >= MAX_MEMBERS) throw new ConvexError(`Groups are limited to ${MAX_MEMBERS} people.`);
    await ctx.db.insert("members", {
      groupId: group._id,
      name,
      household: args.household?.trim().slice(0, 60) || undefined,
      token: newToken(),
      status: "invited",
    });
  },
});

export const updateMember = mutation({
  args: {
    organizerToken: v.string(),
    memberId: v.id("members"),
    household: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const group = await groupByOrganizer(ctx, args.organizerToken);
    const m = await ctx.db.get(args.memberId);
    if (!m || m.groupId !== group._id) throw new ConvexError("Not in this group.");
    if (group.status !== "collecting") throw new ConvexError("Names were already drawn.");
    await ctx.db.patch(m._id, { household: args.household?.trim().slice(0, 60) || undefined });
  },
});

export const removeMember = mutation({
  args: { organizerToken: v.string(), memberId: v.id("members") },
  handler: async (ctx, args) => {
    const group = await groupByOrganizer(ctx, args.organizerToken);
    const m = await ctx.db.get(args.memberId);
    if (!m || m.groupId !== group._id) throw new ConvexError("Not in this group.");
    if (group.status !== "collecting") throw new ConvexError("Names were already drawn.");
    const msgs = await ctx.db
      .query("messages")
      .withIndex("by_member", (q) => q.eq("memberId", m._id))
      .collect();
    for (const msg of msgs) {
      if (msg.audioId) await ctx.storage.delete(msg.audioId);
      await ctx.db.delete(msg._id);
    }
    await ctx.db.delete(m._id);
  },
});

export const drawNames = mutation({
  args: { organizerToken: v.string() },
  handler: async (ctx, { organizerToken }) => {
    const group = await groupByOrganizer(ctx, organizerToken);
    if (group.status !== "collecting") throw new ConvexError("Names were already drawn.");
    const members = await ctx.db
      .query("members")
      .withIndex("by_group", (q) => q.eq("groupId", group._id))
      .collect();
    if (members.length < 3) throw new ConvexError("You need at least 3 people.");
    const notDone = members.filter((m) => m.status !== "approved");
    if (notDone.length)
      throw new ConvexError(`Still waiting on: ${notDone.map((m) => m.name).join(", ")}.`);

    const result = draw(members.map((m) => ({ id: m._id, household: m.household })));
    if (!result)
      throw new ConvexError("No fair draw is possible with these households. Try splitting a household.");

    // Stagger the AI calls a little so a big group doesn't hit API rate limits.
    for (const [i, m] of members.entries()) {
      const recipientId = result.get(m._id)! as typeof m._id;
      await ctx.db.patch(m._id, { recipientId });
      const listId = await ctx.db.insert("giftLists", {
        giverId: m._id,
        recipientId,
        status: "working",
        items: [],
      });
      await ctx.scheduler.runAfter(i * 4000, internal.gifts.generate, { giftListId: listId });
    }
    await ctx.db.patch(group._id, { status: "drawn" });
  },
});
