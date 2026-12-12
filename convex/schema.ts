import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const giftItem = v.object({
  name: v.string(),
  priceUsd: v.number(),
  why: v.string(),
  url: v.optional(v.string()),
  store: v.optional(v.string()),
});

export default defineSchema({
  groups: defineTable({
    name: v.string(),
    budgetMin: v.number(),
    budgetMax: v.number(),
    exchangeDate: v.optional(v.string()),
    organizerToken: v.string(),
    // Where the organizer link is sent, and how a lost link is recovered.
    // Required for new groups; optional so older groups and demos still load.
    organizerEmail: v.optional(v.string()),
    status: v.union(v.literal("collecting"), v.literal("drawn")),
    // One-tap demo group: sample people, skip-interview button, email preview.
    demo: v.optional(v.boolean()),
  })
    .index("by_organizerToken", ["organizerToken"])
    .index("by_organizerEmail", ["organizerEmail"]),

  // "Lost your link?" requests, to limit how often one address can be emailed.
  linkRequests: defineTable({ email: v.string() }).index("by_email", ["email"]),

  members: defineTable({
    groupId: v.id("groups"),
    name: v.string(),
    household: v.optional(v.string()),
    token: v.string(),
    status: v.union(
      v.literal("invited"),
      v.literal("interviewing"),
      v.literal("summarizing"),
      v.literal("review"),
      v.literal("approved"),
    ),
    // True while the AI host is writing its next message.
    hostTyping: v.optional(v.boolean()),
    hostError: v.optional(v.boolean()),
    // What this person's giver will see. Written by AI, edited/approved by the member.
    synopsis: v.optional(v.string()),
    giftHints: v.optional(v.string()),
    recipientId: v.optional(v.id("members")),
  })
    .index("by_token", ["token"])
    .index("by_group", ["groupId"]),

  // Interview transcript. Only the member themself can read it.
  messages: defineTable({
    memberId: v.id("members"),
    role: v.union(v.literal("host"), v.literal("guest")),
    text: v.string(),
    // AI-voice recording of a host message (Convex file storage).
    audioId: v.optional(v.id("_storage")),
  }).index("by_member", ["memberId"]),

  // Gift ideas for one giver -> recipient pair.
  giftLists: defineTable({
    giverId: v.id("members"),
    recipientId: v.id("members"),
    status: v.union(v.literal("working"), v.literal("ready"), v.literal("error")),
    items: v.array(giftItem),
    note: v.optional(v.string()),
  }).index("by_giver", ["giverId"]),
});
