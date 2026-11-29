"use client";

import { useCallback, useEffect, useState } from "react";

const PREF_KEY = "be:readAloud";

// iOS only lets a page speak after it has spoken once during a tap.
// `unlockSpeech()` is called from tap handlers (Let's start, Send, Talk).
let unlocked = false;

function synth(): SpeechSynthesis | null {
  return typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
}

export function unlockSpeech() {
  const s = synth();
  if (!s || unlocked) return;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  s.speak(u);
  unlocked = true;
}

export function speechUnlocked() {
  return unlocked;
}

function cleanForSpeech(text: string) {
  return text.replace(/[*_#`>]/g, "").replace(/\s+/g, " ").trim();
}

/** Read text aloud with the browser's built-in voice. */
export function useSpeaker() {
  const [supported, setSupported] = useState(false);
  // Lazy init is safe: the interview screen only renders on the client (it waits on Convex data).
  const [enabled, setEnabledState] = useState(() => {
    try {
      return typeof localStorage === "undefined" || localStorage.getItem(PREF_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setSupported(synth() !== null);
    return () => synth()?.cancel();
  }, []);

  const stop = useCallback(() => {
    synth()?.cancel();
    setSpeaking(false);
  }, []);

  const speak = useCallback((text: string) => {
    const s = synth();
    if (!s) return;
    s.cancel();
    const u = new SpeechSynthesisUtterance(cleanForSpeech(text));
    u.lang = navigator.language || "en-US";
    u.rate = 0.95;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    s.speak(u);
    unlocked = true;
  }, []);

  const setEnabled = useCallback(
    (on: boolean) => {
      setEnabledState(on);
      if (!on) stop();
      try {
        localStorage.setItem(PREF_KEY, on ? "on" : "off");
      } catch {
        /* ignore */
      }
    },
    [stop],
  );

  return { supported, enabled, setEnabled, speaking, speak, stop };
}
