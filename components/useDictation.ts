"use client";

import { useAction as useConvexAction } from "convex/react";
import { ConvexError } from "convex/values";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";

const MAX_SECONDS = 180;
const VOICE_UNAVAILABLE = "voice_unavailable"; // matches convex/voice.ts

const PAUSED = "Voice answers are paused right now. Please type your answer.";
const SWITCHED =
  "Sorry, that one didn't come through. Tap Talk and say it again: your phone's own voice typing will write it down this time.";

function pickMimeType() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return "";
}

// Minimal Web Speech API types (not in TypeScript's DOM lib).
type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionCtor = new () => Recognition;

function browserRecognition(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const BROWSER_ERRORS: Record<string, string> = {
  "not-allowed":
    "The microphone is blocked. Tap the “aA” or lock icon next to the web address, allow the microphone, then try again.",
  "service-not-allowed": PAUSED,
  "audio-capture": "No microphone was found.",
  network: "Voice typing needs an internet connection. Please try again.",
};

/**
 * Spoken answers. Normally: record, transcribe on the server (ElevenLabs), and
 * add the words to the text box so the person can check them before sending.
 *
 * Free backup: if the server says voice is unavailable (out of credits, no key,
 * down), switch to the browser's own speech recognition for the rest of the
 * visit. If the browser can't do that either, hide Talk and ask them to type.
 */
export function useDictation(token: string, text: string, setText: (t: string) => void, aiVoice = true) {
  const transcribe = useConvexAction(api.voice.transcribe);
  const [mode, setMode] = useState<"server" | "browser" | "off">("off");
  const [listening, setListening] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Live mic loudness (0–1) and seconds recorded, for the on-screen "Listening" meter.
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const meterStop = useRef<(() => void) | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textRef = useRef(text);
  textRef.current = text;

  // Pick a mode after mount so server and client render the same markup.
  useEffect(() => {
    const canRecord = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && pickMimeType() !== null;
    setMode(aiVoice && canRecord ? "server" : browserRecognition() ? "browser" : "off");
  }, [aiVoice]);
  useEffect(
    () => () => {
      if (recorder.current?.state === "recording") recorder.current.stop();
      recognition.current?.abort();
      meterStop.current?.();
    },
    [],
  );

  /** ElevenLabs can't be used: fall back to the browser's recognition, or to typing. */
  const fallBack = useCallback(() => {
    if (browserRecognition()) {
      setMode("browser");
      setError(SWITCHED);
    } else {
      setMode("off");
      setError(PAUSED);
    }
  }, []);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (recorder.current?.state === "recording") recorder.current.stop();
    recognition.current?.stop();
  }, []);

  const startServer = useCallback(async () => {
    let stream: MediaStream;
    try {
      // First call shows the browser's microphone permission prompt.
      // Auto gain lifts quiet voices so people don't have to talk loudly.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      setError(BROWSER_ERRORS["not-allowed"]);
      return;
    }

    const mimeType = pickMimeType() || undefined;
    const rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      meterStop.current?.();
      meterStop.current = null;
      stream.getTracks().forEach((t) => t.stop());
      recorder.current = null;
      setListening(false);
      const type = rec.mimeType || mimeType || "audio/webm";
      const blob = new Blob(chunks, { type });
      if (blob.size < 1000) return;
      setWorking(true);
      try {
        const words = await transcribe({ token, audio: await blob.arrayBuffer(), mimeType: type });
        if (words) {
          const base = textRef.current.trim();
          setText(base ? `${base} ${words}` : words);
        } else {
          setError("I didn't catch that. Please try again.");
        }
      } catch (e) {
        const data = e instanceof ConvexError ? (e.data as unknown) : null;
        if (data && typeof data === "object" && (data as { code?: string }).code === VOICE_UNAVAILABLE) fallBack();
        else setError(typeof data === "string" ? data : "Couldn't turn that into text. Please try again.");
      } finally {
        setWorking(false);
      }
    };

    recorder.current = rec;
    rec.start();
    setListening(true);
    meterStop.current = startMeter(stream, setLevel, setSeconds);
    timer.current = setTimeout(() => stop(), MAX_SECONDS * 1000);
  }, [token, transcribe, setText, stop, fallBack]);

  /** Free: the browser's own speech recognition, writing words in live as they're spoken. */
  const startBrowser = useCallback(() => {
    const Ctor = browserRecognition();
    if (!Ctor) return fallBack();
    const base = textRef.current.trim();
    let finals = "";
    const r = new Ctor();
    r.lang = navigator.language || "en-US";
    r.continuous = true;
    r.interimResults = true;
    const clock = startClock(setLevel, setSeconds);

    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finals += res[0].transcript;
        else interim += res[0].transcript;
      }
      const spoken = (finals + interim).trim();
      setText(base && spoken ? `${base} ${spoken}` : base || spoken);
      clock.pulse(); // no loudness reading here, so bounce the meter when words arrive
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "service-not-allowed") setMode("off");
      setError(BROWSER_ERRORS[e.error] ?? "Voice typing stopped. Please try again.");
    };
    r.onend = () => {
      clock.stop();
      meterStop.current = null;
      recognition.current = null;
      setListening(false);
    };

    recognition.current = r;
    try {
      r.start(); // first call triggers the browser's microphone permission prompt
      setListening(true);
      meterStop.current = clock.stop;
      timer.current = setTimeout(() => stop(), MAX_SECONDS * 1000);
    } catch {
      clock.stop();
      recognition.current = null;
      setError("Couldn't start voice typing. Please try again.");
    }
  }, [setText, stop, fallBack]);

  const start = useCallback(() => {
    if (recorder.current || recognition.current || working) return;
    setError(null);
    if (mode === "server") void startServer();
    else if (mode === "browser") startBrowser();
  }, [mode, working, startServer, startBrowser]);

  return { supported: mode !== "off", listening, working, error, level, seconds, start, stop };
}

/** Elapsed time plus a meter that bounces on `pulse()`; for browser recognition. */
function startClock(setLevel: (n: number) => void, setSeconds: (n: number) => void) {
  const began = Date.now();
  let level = 0;
  setSeconds(0);
  setLevel(0);
  const tick = setInterval(() => {
    setSeconds(Math.floor((Date.now() - began) / 1000));
    level *= 0.75;
    setLevel(level);
  }, 80);
  return {
    pulse: () => {
      level = 0.7;
    },
    stop: () => {
      clearInterval(tick);
      setLevel(0);
    },
  };
}

/** Watch mic loudness and elapsed time; returns a function that stops watching. */
function startMeter(stream: MediaStream, setLevel: (n: number) => void, setSeconds: (n: number) => void) {
  const began = Date.now();
  setSeconds(0);
  setLevel(0);
  let ctx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
  } catch {
    analyser = null; // meter is a nicety; recording still works without it
  }
  const buf = analyser ? new Uint8Array(analyser.fftSize) : null;
  const tick = setInterval(() => {
    setSeconds(Math.floor((Date.now() - began) / 1000));
    if (!analyser || !buf) return;
    analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (const b of buf) sum += ((b - 128) / 128) ** 2;
    setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
  }, 80);
  return () => {
    clearInterval(tick);
    setLevel(0);
    ctx?.close().catch(() => {});
  };
}
