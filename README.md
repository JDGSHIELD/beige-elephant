# Beige Elephant

Holiday gift exchanges (Pollyanna / Secret Santa) where the gifts actually fit.

1. An organizer creates a group, sets a price range, and adds people.
2. Each person gets a private link. No accounts or passwords: the link is the login.
3. A friendly AI host ("Holly") asks about 8 open-ended questions: their year, what they're into, where they wish their focus went, goals, taste, and practical gift clues.
4. The AI writes a short summary. **The person edits and approves it.** Only the approved summary is ever shared; the transcript isn't.
5. The organizer draws names: no self-draws, and nobody draws someone in their own household.
6. Each giver opens the same link to see their person's summary plus about 8 specific, price-checked gift ideas across the budget.

Built to be senior-friendly: big type, one thing per screen, and typing or phone-keyboard dictation for answers.

## Stack

- **Next.js** (frontend), hosted on **Vercel**
- **Convex** (database plus server functions; the AI calls run here)
- **Claude API** for the interview, the summary, and gift ideas (with built-in web search)

## Deploy without a terminal

1. **Convex:** sign in at [dashboard.convex.dev](https://dashboard.convex.dev) with GitHub and create a project.
   - Go to *Settings → Environment Variables* and add `ANTHROPIC_API_KEY` (from [console.anthropic.com](https://console.anthropic.com)).
   - Optional: `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`).
   - For the AI voice and voice answers: `ELEVENLABS_API_KEY` (from elevenlabs.io). Optional: `ELEVENLABS_VOICE_ID` (pick a voice in their Voice Library). Without the key, or if ElevenLabs runs out of credits, the app falls back for free: Holly uses the browser's built-in voice, and Talk switches to the browser's own speech recognition (or asks people to type where the browser can't).
   - For organizer emails (the organizer link when a group is created, and "Lost your organizer link?"): `RESEND_API_KEY` (from resend.com) and `EMAIL_FROM`, e.g. `Beige Elephant <hello@yourdomain.com>`, on a domain you have verified in Resend. Optional: `SITE_URL` (defaults to https://beige-elephant-gold.vercel.app). Without the key, nothing is sent; organizers still see their link on screen.
   - Go to *Settings → URL & Deploy Key* and create a **Production deploy key**.
2. **Vercel:** import this GitHub repo.
   - Build command: `npx convex deploy --cmd 'npm run build'`
   - Environment variable: `CONVEX_DEPLOY_KEY` = the key from step 1.
   - `NEXT_PUBLIC_CONVEX_URL` is filled in automatically by `convex deploy` during the build.
3. Push to `main` and Vercel deploys both the site and the Convex functions.

## Develop

```
npm install
npx convex dev      # first run links a Convex project and writes .env.local
npm run dev
npm test            # vitest: name draw plus the full flow against a mocked Claude
```

`convex/_generated/` is committed. `npx convex dev` regenerates it.

## Privacy model (v0)

- Links are unguessable random tokens. Anyone holding a link can open that person's page, so treat links like house keys.
- The organizer page shows status only, never answers or who drew whom. The organizer does see everyone's links in order to send them, so it runs on trust (the same as drawing names from a hat).
- The interview transcript is visible only on that person's own link and is never sent to their giver.
- AI calls go to the Anthropic API. Audio is never recorded; dictation happens on the person's own keyboard.

## Cost

Hosting fits in the Vercel and Convex free tiers for family-sized groups. Claude usage is roughly an interview (about 8 short turns) plus a summary plus one gift search per person, which comes to well under a dollar per person on Sonnet. Check current [API pricing](https://www.anthropic.com/pricing).

## Roadmap

- Voice answers through Whisper (turn-based: record, transcribe, reply)
- Host themes (elf, Santa) on top of the same interview
- Auto-delete transcripts after the exchange date
- Text/email the links directly from the organizer page
