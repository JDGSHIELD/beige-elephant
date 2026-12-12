import { v } from "convex/values";
import { internalAction, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { createdEmail, recoveryEmail, type OrganizerLink } from "./lib/organizerEmails";

// Sends mail through Resend (resend.com). Set in the Convex dashboard:
//   RESEND_API_KEY  - from resend.com/api-keys
//   EMAIL_FROM      - e.g. "Beige Elephant <hello@yourdomain.com>", on a domain verified in Resend
//   SITE_URL        - optional; the app's address, used to build links
// Without RESEND_API_KEY nothing is sent (the organizer still sees their link on screen).

const DEFAULT_SITE = "https://beige-elephant-gold.vercel.app";

function siteUrl() {
  return (process.env.SITE_URL ?? DEFAULT_SITE).replace(/\/+$/, "");
}

export function organizerLink(token: string) {
  return `${siteUrl()}/o/${token}`;
}

async function send(to: string, mail: { subject: string; html: string; text: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn("RESEND_API_KEY is not set; organizer email not sent.");
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? "Beige Elephant <onboarding@resend.dev>",
      to: [to],
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    }),
  });
  if (!res.ok) console.error("Resend failed", res.status, await res.text());
}

export const groupForEmail = internalQuery({
  args: { groupId: v.id("groups") },
  handler: async (ctx, { groupId }) => {
    const g = await ctx.db.get(groupId);
    return g?.organizerEmail ? { email: g.organizerEmail, name: g.name, token: g.organizerToken } : null;
  },
});

export const groupsForAddress = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const groups = await ctx.db
      .query("groups")
      .withIndex("by_organizerEmail", (q) => q.eq("organizerEmail", email))
      .collect();
    return groups.filter((g) => !g.demo).map((g) => ({ name: g.name, token: g.organizerToken }));
  },
});

/** Sent when a group is created, or when an email is added to an older group. */
export const sendOrganizerLink = internalAction({
  args: { groupId: v.id("groups") },
  handler: async (ctx, { groupId }) => {
    const g = await ctx.runQuery(internal.email.groupForEmail, { groupId });
    if (!g) return;
    await send(g.email, createdEmail({ groupName: g.name, link: organizerLink(g.token) }));
  },
});

/** "Lost your link?": email every group's organizer link for this address. */
export const sendRecovery = internalAction({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const groups = await ctx.runQuery(internal.email.groupsForAddress, { email });
    if (!groups.length) return; // say nothing, so the form can't reveal who has groups
    const links: OrganizerLink[] = groups.map((g) => ({ groupName: g.name, link: organizerLink(g.token) }));
    await send(email, recoveryEmail(links));
  },
});
