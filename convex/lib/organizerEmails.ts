// Emails that carry organizer links: the one sent when a group is created, and
// the "lost your link?" email that lists every group for an address.

const C = { paper: "#f7f1e6", card: "#fffdf8", ink: "#2b2620", muted: "#6b6257", line: "#e2d8c6", accent: "#8a5a2b" };
const SERIF = `'Iowan Old Style','Palatino Linotype',Georgia,serif`;
const SANS = `-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export type OrganizerLink = { groupName: string; link: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trimmed, lower-cased address, or null if it doesn't look like an email. */
export function normalizeEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

function button(l: OrganizerLink) {
  return `<tr><td style="padding:8px 0">
  <div style="font:600 18px ${SERIF};color:${C.ink};margin-bottom:8px">${esc(l.groupName)}</div>
  <a href="${esc(l.link)}" style="display:inline-block;background:${C.accent};color:#fff;text-decoration:none;font:600 17px ${SANS};padding:12px 22px;border-radius:10px">Open organizer page</a>
</td></tr>`;
}

function wrap(heading: string, intro: string, links: OrganizerLink[]) {
  return `<!doctype html><html><body style="margin:0;background:${C.paper}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper};padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${C.card};border:1px solid ${C.line};border-radius:16px;padding:28px">
<tr><td style="font:600 13px ${SANS};letter-spacing:2px;text-transform:uppercase;color:${C.accent}">Beige Elephant</td></tr>
<tr><td style="font:400 26px ${SERIF};color:${C.ink};padding:8px 0 12px">${esc(heading)}</td></tr>
<tr><td style="font:17px/1.5 ${SANS};color:${C.ink};padding-bottom:12px">${esc(intro)}</td></tr>
${links.map(button).join("\n")}
<tr><td style="font:15px/1.5 ${SANS};color:${C.muted};padding-top:16px">Anyone with this link can manage the group, so keep it to yourself. Lost it again? Use “Lost your organizer link?” on the home page.</td></tr>
</table></td></tr></table></body></html>`;
}

function plain(intro: string, links: OrganizerLink[]) {
  return `${intro}\n\n${links.map((l) => `${l.groupName}\n${l.link}`).join("\n\n")}\n\nAnyone with this link can manage the group, so keep it to yourself.`;
}

export function createdEmail(l: OrganizerLink) {
  const intro = `Your gift exchange is set up. Here's your organizer link: use it to add people, see who's finished, and draw names.`;
  return {
    subject: `Your organizer link for ${l.groupName}`,
    html: wrap(`${l.groupName} is ready`, intro, [l]),
    text: plain(intro, [l]),
  };
}

export function recoveryEmail(links: OrganizerLink[]) {
  const intro =
    links.length === 1
      ? "Here's the organizer link you asked for."
      : `Here are the organizer links for your ${links.length} groups.`;
  return {
    subject: "Your Beige Elephant organizer link",
    html: wrap("Your organizer link", intro, links),
    text: plain(intro, links),
  };
}
