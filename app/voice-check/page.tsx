"use client";

import { useAction } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { Button, Card, Title } from "@/components/ui";

type Result = Awaited<ReturnType<ReturnType<typeof useAction<typeof api.voice.diagnose>>>>;

export default function VoiceCheck() {
  const diagnose = useAction(api.voice.diagnose);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <Title>Voice check</Title>
      <p className="text-lg text-muted">Tests the ElevenLabs connection: makes one short audio clip, then turns it back into text.</p>
      <Button
        className="w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            setResult(await diagnose({}));
          } catch (e) {
            setError(String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Checking…" : "Run voice check"}
      </Button>
      {error && <Card><pre className="whitespace-pre-wrap text-base">{error}</pre></Card>}
      {result && (
        <Card className="space-y-3 text-lg">
          <p>Key set on server: <strong>{result.keySet ? "yes" : "NO"}</strong>{result.keyHint ? ` (${result.keyHint})` : ""}</p>
          <p>Voice ID: <code>{result.voiceId}</code></p>
          {result.tts && (
            <p>
              Holly&apos;s voice: <strong>{result.tts.ok ? "working" : `FAILED (${result.tts.status})`}</strong>
              <br />
              <span className="break-words text-base text-muted">{result.tts.detail}</span>
            </p>
          )}
          {result.stt && (
            <p>
              Voice answers: <strong>{result.stt.ok ? "working" : `FAILED (${result.stt.status})`}</strong>
              <br />
              <span className="break-words text-base text-muted">{result.stt.detail}</span>
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
