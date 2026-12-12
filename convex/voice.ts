import { v, ConvexError } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";

// ElevenLabs: a natural voice for Holly (text-to-speech) and transcription of
// recorded answers (speech-to-text). Set ELEVENLABS_API_KEY in the Convex dashboard.
// Optional: ELEVENLABS_VOICE_ID (pick one at elevenlabs.io/app/voice-library),
// ELEVENLABS_TTS_MODEL.

const API = "https://api.elevenlabs.io/v1";
const DEFAULT_VOICE = "EXAVITQu4vr4xnSDxMaL"; // "Sarah": warm, calm, clear
const MAX_AUDIO_BYTES = 6 * 1024 * 1024; // ~3+ minutes of compressed speech

// Sent to the page when ElevenLabs can't be used at all (no key, out of credits,
// bad key, rate-limited, or down). The page then switches to the browser's own
// free speech recognition, or asks the person to type.
export const VOICE_UNAVAILABLE = "voice_unavailable";
function unavailable(): never {
  throw new ConvexError({ code: VOICE_UNAVAILABLE, message: "Voice answers are paused right now. Please type your answer." });
}

function key() {
  return process.env.ELEVENLABS_API_KEY?.trim() || null;
}

function cleanForSpeech(text: string) {
  return text.replace(/[*_#`>]/g, "").replace(/\s+/g, " ").trim();
}

/** Record Holly's message as audio right after it's written, so it plays instantly. */
export const prepare = internalAction({
  args: { messageId: v.id("messages") },
  handler: async (ctx, { messageId }) => {
    const apiKey = key();
    if (!apiKey) return; // no AI voice configured: the page falls back to the browser voice
    const msg = await ctx.runQuery(internal.members.hostMessage, { messageId });
    if (!msg) return;

    const voice = process.env.ELEVENLABS_VOICE_ID ?? DEFAULT_VOICE;
    const res = await fetch(`${API}/text-to-speech/${voice}?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": apiKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({
        text: cleanForSpeech(msg.text),
        model_id: process.env.ELEVENLABS_TTS_MODEL ?? "eleven_flash_v2_5",
        voice_settings: { stability: 0.6, similarity_boost: 0.75, speed: 0.95 },
      }),
    });
    if (!res.ok) {
      console.error("ElevenLabs TTS failed", res.status, await res.text());
      return;
    }
    const audioId = await ctx.storage.store(new Blob([await res.arrayBuffer()], { type: "audio/mpeg" }));
    await ctx.runMutation(internal.members.attachAudio, { messageId, audioId });
  },
});

/** Turn a recorded answer into text. Called from the interview page. */
export const transcribe = action({
  args: { token: v.string(), audio: v.bytes(), mimeType: v.string() },
  handler: async (ctx, { token, audio, mimeType }): Promise<string> => {
    const member = await ctx.runQuery(internal.members.forVoice, { token });
    if (!member || member.status !== "interviewing") throw new ConvexError("The interview isn't open.");
    if (audio.byteLength > MAX_AUDIO_BYTES) throw new ConvexError("That recording is too long. Try a shorter answer.");
    if (audio.byteLength < 1000) return "";
    const apiKey = key();
    if (!apiKey) unavailable();

    const ext = mimeType.includes("mp4") || mimeType.includes("m4a") ? "m4a" : mimeType.includes("ogg") ? "ogg" : "webm";
    const form = new FormData();
    form.append("model_id", process.env.ELEVENLABS_STT_MODEL ?? "scribe_v2");
    form.append("tag_audio_events", "false");
    form.append("file", new Blob([audio], { type: mimeType || "audio/webm" }), `answer.${ext}`);

    const res = await fetch(`${API}/speech-to-text`, {
      method: "POST",
      headers: { "xi-api-key": apiKey },
      body: form,
    });
    if (!res.ok) {
      console.error("ElevenLabs STT failed", res.status, await res.text());
      // 401 covers both a bad key and "quota_exceeded"; 402/429/5xx: no credits, too busy, or down.
      if (res.status === 401 || res.status === 402 || res.status === 403 || res.status === 429 || res.status >= 500) {
        unavailable();
      }
      throw new ConvexError("Couldn't hear that clearly. Please try again or type your answer.");
    }
    const data = (await res.json()) as { text?: string };
    return (data.text ?? "").trim();
  },
});

/**
 * Health check for the ElevenLabs setup, shown at /voice-check.
 * Speaks one short sentence, then transcribes that audio back.
 * Returns ElevenLabs' own error text (never the key) so problems are easy to spot.
 */
export const diagnose = action({
  args: {},
  handler: async () => {
    const apiKey = key();
    const result: {
      keySet: boolean;
      keyHint: string | null;
      voiceId: string;
      tts: { ok: boolean; status: number; detail: string } | null;
      stt: { ok: boolean; status: number; detail: string } | null;
    } = {
      keySet: !!apiKey,
      // Shows only the length and whether it has stray spaces, never the key itself.
      keyHint: apiKey
        ? `${apiKey.length} characters${apiKey !== apiKey.trim() ? ", HAS LEADING/TRAILING SPACES" : ""}`
        : null,
      voiceId: process.env.ELEVENLABS_VOICE_ID ?? DEFAULT_VOICE,
      tts: null,
      stt: null,
    };
    if (!apiKey) return result;

    const tts = await fetch(`${API}/text-to-speech/${result.voiceId}?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": apiKey.trim(), "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({
        text: "Hello, this is a voice check.",
        model_id: process.env.ELEVENLABS_TTS_MODEL ?? "eleven_flash_v2_5",
      }),
    });
    if (!tts.ok) {
      result.tts = { ok: false, status: tts.status, detail: (await tts.text()).slice(0, 600) };
      return result;
    }
    const audio = await tts.arrayBuffer();
    result.tts = { ok: true, status: tts.status, detail: `${audio.byteLength} bytes of audio` };

    const form = new FormData();
    form.append("model_id", process.env.ELEVENLABS_STT_MODEL ?? "scribe_v2");
    form.append("file", new Blob([audio], { type: "audio/mpeg" }), "check.mp3");
    const stt = await fetch(`${API}/speech-to-text`, {
      method: "POST",
      headers: { "xi-api-key": apiKey.trim() },
      body: form,
    });
    const body = (await stt.text()).slice(0, 600);
    result.stt = { ok: stt.ok, status: stt.status, detail: body };
    return result;
  },
});
