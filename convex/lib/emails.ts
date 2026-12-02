// The email each giver gets after names are drawn.
// Plain inline-styled tables so it renders the same in Gmail, Apple Mail and Outlook.
// Nothing here sends mail yet; a sender (e.g. Resend) can call matchEmail() later.

export type EmailGift = { name: string; priceUsd: number; why: string; url?: string; store?: string };

export type MatchEmailInput = {
  giverName: string;
  recipientName: string;
  groupName: string;
  budgetMin: number;
  budgetMax: number;
  exchangeDate?: string;
  synopsis: string;
  giftHints?: string;
  gifts: EmailGift[];
  link: string; // the giver's own private page
};

const C = {
  paper: "#f7f1e6",
  card: "#fffdf8",
  ink: "#2b2620",
  muted: "#6b6257",
  line: "#e2d8c6",
  accent: "#8a5a2b",
  leaf: "#3f6b4a",
};
const SERIF = `'Iowan Old Style','Palatino Linotype',Georgia,serif`;
const SANS = `-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function hintLines(h?: string) {
  return (h ?? "")
    .split("\n")
    .map((l) => l.replace(/^\s*[-•*]\s*/, "").trim())
    .filter(Boolean);
}

function safeUrl(u?: string) {
  return u && /^https?:\/\//.test(u) ? u : undefined;
}

export function matchSubject(i: Pick<MatchEmailInput, "groupName">) {
  return `🎁 ${i.groupName}: you've drawn a name`;
}

export function matchEmail(i: MatchEmailInput) {
  const subject = matchSubject(i);
  const budget = `$${i.budgetMin}–$${i.budgetMax}`;
  const when = i.exchangeDate ? ` by <strong>${esc(i.exchangeDate)}</strong>` : "";
  const hints = hintLines(i.giftHints);
  const gifts = [...i.gifts].sort((a, b) => a.priceUsd - b.priceUsd).slice(0, 10);

  const giftRows = gifts
    .map((g) => {
      const url = safeUrl(g.url);
      const link = url
        ? `<a href="${esc(url)}" style="color:${C.accent};text-decoration:underline;font-size:16px;">View${g.store ? ` at ${esc(g.store)}` : ""}</a>`
        : g.store
          ? `<span style="font:15px/1.4 ${SANS};color:${C.muted};">${esc(g.store)}</span>`
          : "";
      return `<tr><td style="padding:14px 0;border-top:1px solid ${C.line};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td style="font:600 18px/1.35 ${SANS};color:${C.ink};">${esc(g.name)}</td>
    <td align="right" valign="top" style="font:600 18px/1.35 ${SANS};color:${C.leaf};white-space:nowrap;padding-left:12px;">~$${g.priceUsd}</td>
  </tr></table>
  <div style="font:16px/1.5 ${SANS};color:${C.muted};margin-top:4px;">${esc(g.why)}</div>
  ${link ? `<div style="margin-top:6px;">${link}</div>` : ""}
</td></tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;">You're giving a gift to ${esc(i.recipientName)}. Here's who they are and some ideas.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">

<tr><td style="font:600 13px/1 ${SANS};letter-spacing:2px;text-transform:uppercase;color:${C.accent};padding:0 4px 12px;">${esc(i.groupName)}</td></tr>

<tr><td style="background:${C.card};border:1px solid ${C.line};border-radius:16px;padding:28px 24px;">
  <div style="font:18px/1.5 ${SANS};color:${C.ink};">Hi ${esc(i.giverName)},</div>
  <div style="font:400 32px/1.2 ${SERIF};color:${C.ink};margin:14px 0 10px;">You're giving a gift to <strong>${esc(i.recipientName)}</strong>!</div>
  <div style="font:17px/1.5 ${SANS};color:${C.muted};">Keep it a secret 🤫 Budget: <strong style="color:${C.ink};">${budget}</strong>${when}.</div>
</td></tr>

<tr><td style="height:16px;"></td></tr>

<tr><td style="background:${C.card};border:1px solid ${C.line};border-radius:16px;padding:24px;">
  <div style="font:400 24px/1.2 ${SERIF};color:${C.ink};margin-bottom:12px;">About ${esc(i.recipientName)}</div>
  <div style="font:18px/1.6 ${SANS};color:${C.ink};">${esc(i.synopsis).replace(/\n/g, "<br>")}</div>
  ${
    hints.length
      ? `<div style="font:600 15px/1 ${SANS};color:${C.muted};text-transform:uppercase;letter-spacing:1px;margin:20px 0 8px;">Gift clues</div>
  <ul style="margin:0;padding-left:20px;font:17px/1.55 ${SANS};color:${C.muted};">${hints.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>`
      : ""
  }
</td></tr>

<tr><td style="height:16px;"></td></tr>

<tr><td style="background:${C.card};border:1px solid ${C.line};border-radius:16px;padding:24px 24px 10px;">
  <div style="font:400 24px/1.2 ${SERIF};color:${C.ink};margin-bottom:6px;">Gift ideas</div>
  <div style="font:15px/1.4 ${SANS};color:${C.muted};margin-bottom:6px;">From small treats to a stretch pick. Prices are estimates, so double-check before buying.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${giftRows}</table>
</td></tr>

<tr><td align="center" style="padding:24px 0 8px;">
  <a href="${esc(i.link)}" style="display:inline-block;background:${C.accent};color:#fff;font:600 19px/1 ${SANS};text-decoration:none;padding:18px 32px;border-radius:12px;">Open my page</a>
  <div style="font:15px/1.5 ${SANS};color:${C.muted};margin-top:12px;">Your page always has the latest ideas and links.</div>
</td></tr>

<tr><td style="font:13px/1.5 ${SANS};color:${C.muted};text-align:center;padding:16px 8px 0;">
  This link is your private key to ${esc(i.groupName)}. Please don't forward this email.<br>Sent by Beige Elephant for your organizer.
</td></tr>

</table></td></tr></table>
</body></html>`;

  const text = [
    `Hi ${i.giverName},`,
    ``,
    `You're giving a gift to ${i.recipientName}! Keep it a secret. Budget: ${budget}${i.exchangeDate ? ` by ${i.exchangeDate}` : ""}.`,
    ``,
    `ABOUT ${i.recipientName.toUpperCase()}`,
    i.synopsis,
    ...(hints.length ? [``, `Gift clues:`, ...hints.map((h) => `- ${h}`)] : []),
    ``,
    `GIFT IDEAS (prices are estimates)`,
    ...gifts.map((g) => `- ${g.name} (~$${g.priceUsd}): ${g.why}${safeUrl(g.url) ? ` ${g.url}` : ""}`),
    ``,
    `Your page: ${i.link}`,
    `This link is your private key. Please don't forward this email.`,
  ].join("\n");

  return { subject, html, text };
}
