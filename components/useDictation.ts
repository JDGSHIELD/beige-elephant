"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERRORS: Record<string, string> = {
  "not-allowed":
    "The microphone is blocked. Tap the lock or “aA” next to the web address, allow the microphone, then try again.",
  "service-not-allowed":
    "This browser won't allow voice typing here. Try the microphone on your keyboard instead.",
  "audio-capture": "No microphone was found.",
  network: "Voice typing needs an internet connection. Please try again.",
};

/**
 * Speech-to-text into a text box. Words spoken are appended after whatever
 * was already typed (`base`), updating live as the person talks.
 */
export function useDictation(text: string, setText: (t: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);

  // Detect after mount so server and client render the same markup.
  useEffect(() => setSupported(getCtor() !== null), []);
  useEffect(() => () => rec.current?.abort(), []);

  const stop = useCallback(() => {
    rec.current?.stop();
  }, []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor || rec.current) return;
    setError(null);

    const base = text.trim();
    let finals = "";
    const r = new Ctor();
    r.lang = navigator.language || "en-US";
    r.continuous = true;
    r.interimResults = true;

    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finals += res[0].transcript;
        else interim += res[0].transcript;
      }
      const spoken = (finals + interim).trim();
      setText(base && spoken ? `${base} ${spoken}` : base || spoken);
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      setError(ERRORS[e.error] ?? "Voice typing stopped. Please try again.");
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
    };

    rec.current = r;
    try {
      r.start(); // first call triggers the browser's microphone permission prompt
      setListening(true);
    } catch {
      rec.current = null;
      setError("Couldn't start voice typing. Please try again.");
    }
  }, [text, setText]);

  return { supported, listening, error, start, stop };
}
