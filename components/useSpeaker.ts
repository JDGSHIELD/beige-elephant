"use client";

import { useCallback, useEffect, useState } from "react";

const PREF_KEY = "be:readAloud";

// Phones only let a page play sound after a tap. `unlockSpeech()` is called from
// tap handlers (Let's start, Send, Talk) and primes one shared <audio> element,
// which can then play Holly's voice later without another tap.
let unlocked = false;
let player: HTMLAudioElement | null = null;
const listeners = new Set<(speaking: boolean) => void>();

function synth(): SpeechSynthesis | null {
  return typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
}

function silentWavUrl() {
  const samples = 800;
  const buf = new ArrayBuffer(44 + samples * 2);
  const d = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  d.setUint32(4, 36 + samples * 2, true);
  str(8, "WAVEfmt ");
  d.setUint32(16, 16, true);
  d.setUint16(20, 1, true);
  d.setUint16(22, 1, true);
  d.setUint32(24, 8000, true);
  d.setUint32(28, 16000, true);
  d.setUint16(32, 2, true);
  d.setUint16(34, 16, true);
  str(36, "data");
  d.setUint32(40, samples * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

function setSpeaking(on: boolean) {
  listeners.forEach((l) => l(on));
}

function getPlayer() {
  if (typeof window === "undefined") return null;
  if (!player) {
    player = new Audio();
    player.preload = "auto";
    player.onplaying = () => setSpeaking(true);
    player.onended = () => setSpeaking(false);
    player.onpause = () => setSpeaking(false);
    player.onerror = () => setSpeaking(false);
  }
  return player;
}

export function unlockSpeech() {
  if (unlocked) return;
  const p = getPlayer();
  if (p) {
    p.muted = true;
    p.src = silentWavUrl();
    p.play()
      .then(() => {
        p.pause();
        p.muted = false;
      })
      .catch(() => {
        p.muted = false;
      });
  }
  const s = synth();
  if (s) {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    s.speak(u);
  }
  unlocked = true;
}

export function speechUnlocked() {
  return unlocked;
}

function cleanForSpeech(text: string) {
  return text.replace(/[*_#`>]/g, "").replace(/\s+/g, " ").trim();
}

/**
 * Read Holly's messages aloud. Uses the AI-voice recording when there is one,
 * otherwise the browser's built-in voice.
 */
export function useSpeaker() {
  const [enabled, setEnabledState] = useState(() => {
    try {
      return typeof localStorage === "undefined" || localStorage.getItem(PREF_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const [speaking, setSpeakingState] = useState(false);

  useEffect(() => {
    listeners.add(setSpeakingState);
    return () => {
      listeners.delete(setSpeakingState);
      player?.pause();
      synth()?.cancel();
    };
  }, []);

  const stop = useCallback(() => {
    player?.pause();
    synth()?.cancel();
    setSpeaking(false);
  }, []);

  const speak = useCallback((text: string, audioUrl?: string | null) => {
    player?.pause();
    synth()?.cancel();

    if (audioUrl) {
      const p = getPlayer();
      if (p) {
        p.muted = false;
        p.src = audioUrl;
        p.play().catch(() => setSpeaking(false));
        unlocked = true;
        return;
      }
    }

    const s = synth();
    if (!s) return;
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

  return { supported: true, enabled, setEnabled, speaking, speak, stop };
}
