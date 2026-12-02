import { v, ConvexError } from "convex/values";
import { internalMutation } from "./_generated/server";
import { newToken } from "./lib/tokens";
import { SAMPLE_PROFILES } from "./lib/sampleProfiles";

const SAMPLE_NAMES = ["Aunt Rose", "Cousin Dev", "Maya", "Uncle Frank", "Grandma June", "Sam"];

// Testing helper. Run it from the Convex dashboard (Functions → dev:fillSampleProfiles)
// with the token from your organizer link (the part after /o/).
// Everyone who hasn't approved a summary gets a made-up one, so you can draw names right away.
// Real, approved interviews are left alone. Internal only: it can't be called from the website.
export const fillSampleProfiles = internalMutation({
  args: { organizerToken: v.string(), minPeople: v.optional(v.number()) },
  handler: async (ctx, { organizerToken, minPeople = 4 }) => {
    const group = await ctx.db
      .query("groups")
      .withIndex("by_organizerToken", (q) => q.eq("organizerToken", organizerToken))
      .unique();
    if (!group) throw new ConvexError("No group with that organizer token.");
    if (group.status !== "collecting") throw new ConvexError("Names were already drawn.");

    const members = await ctx.db
      .query("members")
      .withIndex("by_group", (q) => q.eq("groupId", group._id))
      .collect();

    // Top up small groups with sample people so a draw is possible.
    const taken = new Set(members.map((m) => m.name));
    const extra = Math.max(0, Math.min(minPeople, 20) - members.length);
    const added: string[] = [];
    for (const name of SAMPLE_NAMES.filter((n) => !taken.has(n)).slice(0, extra)) {
      await ctx.db.insert("members", { groupId: group._id, name, token: newToken(), status: "invited" });
      added.push(name);
    }

    const all = await ctx.db
      .query("members")
      .withIndex("by_group", (q) => q.eq("groupId", group._id))
      .collect();
    const filled: string[] = [];
    let p = 0;
    for (const m of all) {
      if (m.status === "approved") continue;
      const s = SAMPLE_PROFILES[p++ % SAMPLE_PROFILES.length];
      await ctx.db.patch(m._id, {
        status: "approved",
        hostTyping: false,
        hostError: false,
        synopsis: s.synopsis.replaceAll("{name}", m.name),
        giftHints: s.giftHints,
      });
      filled.push(m.name);
    }
    return { added, filled, keptReal: all.filter((m) => m.status === "approved").map((m) => m.name) };
  },
});
