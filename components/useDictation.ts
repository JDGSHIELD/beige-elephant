"use client";

import { useAction as useConvexAction } from "convex/react";
import { ConvexError } from "convex/values";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";

const MAX_SECONDS = 180;

function pickMimeType() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return "";
}

/**
 * Record a spoken answer, transcribe it on the server, and add the words to the
 * text box so the person can check them before sending. Works on iPhone and
 * Android, where the browser's built-in speech recognition often doesn't.
 */
export function useDictation(token: string, text: string, setText: (t: string) => void) {
  const transcribe = useConvexAction(api.voice.transcribe);
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    setSupported(typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && pickMimeType() !== null);
  }, []);
  useEffect(
    () => () => {
      if (recorder.current?.state === "recording") recorder.current.stop();
    },
    [],
  );

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  const start = useCallback(async () => {
    if (recorder.current || working) return;
    setError(null);
    let stream: MediaStream;
    try {
      // First call shows the browser's microphone permission prompt.
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(
        "The microphone is blocked. Tap the “aA” or lock icon next to the web address, allow the microphone, then try again.",
      );
      return;
    }

    const mimeType = pickMimeType() || undefined;
    const rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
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
        setError(e instanceof ConvexError ? String(e.data) : "Couldn't turn that into text. Please try again.");
      } finally {
        setWorking(false);
      }
    };

    recorder.current = rec;
    rec.start();
    setListening(true);
    timer.current = setTimeout(() => stop(), MAX_SECONDS * 1000);
  }, [token, transcribe, setText, stop, working]);

  return { supported, listening, working, error, start, stop };
}
