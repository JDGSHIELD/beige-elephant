"use client";

import { useMutation, useQuery } from "convex/react";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { Button, Card, ErrorNote, Field, Loading, Title, inputClass, useAction } from "@/components/ui";
import { useDictation } from "@/components/useDictation";
import { speechUnlocked, unlockSpeech, useSpeaker } from "@/components/useSpeaker";
import { useWakeLock } from "@/components/useWakeLock";

type View = NonNullable<ReturnType<typeof useMemberView>>;

function useMemberView(token: string) {
  return useQuery(api.members.view, { token });
}

export default function MemberPage() {
  const { token } = useParams<{ token: string }>();
  const view = useMemberView(token);

  if (view === undefined) return <Loading />;
  if (view === null) return <Loading label="This link isn't valid. Ask your organizer for a new one." />;

  if (view.group.status === "drawn") return <Giving view={view} token={token} />;

  switch (view.status) {
    case "invited":
      return <Welcome view={view} token={token} />;
    case "interviewing":
      return <Interview view={view} token={token} />;
    case "summarizing":
      return <Loading label="Thanks! Writing up a short summary for you to check…" />;
    case "review":
      return <Review view={view} token={token} />;
    case "approved":
      return <Done view={view} token={token} />;
  }
}

function Welcome({ view, token }: { view: View; token: string }) {
  const start = useMutation(api.members.startInterview);
  const skip = useMutation(api.demo.useSampleProfile);
  const { busy, error, run } = useAction();
  return (
    <div className="space-y-6">
      <p className="text-base font-semibold uppercase tracking-widest text-accent">{view.group.name}</p>
      <Title>Hi {view.name}!</Title>
      <Card className="space-y-4">
        <p className="text-xl">
          This is a short, friendly chat — about 8 questions — so whoever draws your name can pick a gift you&apos;ll
          really like.
        </p>
        <ul className="list-disc space-y-2 pl-6 text-lg text-muted">
          <li>Each question is read out loud. You can turn that off.</li>
          <li>Answer as much or as little as you like.</li>
          <li>
            Typing is fine. Or tap <strong>Talk</strong>, say your answer, then tap <strong>Stop</strong>. Your browser will ask to use the
            microphone the first time.
          </li>
          <li>At the end you&apos;ll see a short summary and can change anything before it&apos;s shared.</li>
          <li>Your full answers are never shown to anyone.</li>
        </ul>
        <ErrorNote error={error} />
        <Button className="w-full" disabled={busy} onClick={() => {
            unlockSpeech();
            run(() => start({ token }));
          }}
        >
          Let&apos;s start
        </Button>
        {view.group.demo && (
          <Button variant="plain" className="w-full" disabled={busy} onClick={() => run(() => skip({ token }))}>
            Demo: skip the chat and use a sample profile
          </Button>
        )}
      </Card>
    </div>
  );
}

function Interview({ view, token }: { view: View; token: string }) {
  const send = useMutation(api.members.sendAnswer);
  const finish = useMutation(api.members.finishEarly);
  const retry = useMutation(api.members.retryReply);
  const { busy, error, run } = useAction();
  const [text, setText] = useState("");
  const mic = useDictation(token, text, setText, view.aiVoice);
  const bottom = useRef<HTMLDivElement>(null);
  const locked = view.hostTyping || view.hostError;

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [view.messages.length, view.hostTyping]);

  // Stop listening while the host is replying.
  const { listening, stop } = mic;
  useEffect(() => {
    if (locked && listening) stop();
  }, [locked, listening, stop]);

  // Read each new question aloud. Questions already on screen when the page
  // loads aren't read (phones block speech until a tap); "Hear again" covers that.
  const speaker = useSpeaker();
  const lastHost = [...view.messages].reverse().find((m) => m.role === "host");
  // With the AI voice, wait for the recording (usually ~1–2s); if it doesn't
  // arrive, fall back to the browser's voice so nobody is left waiting.
  const spokenId = useRef<string | null>(null);
  const { enabled: readAloud, speak } = speaker;
  const lastHostId = lastHost?._id;
  const lastHostText = lastHost?.text;
  const lastHostAudio = lastHost?.audioUrl ?? null;
  useEffect(() => {
    if (!lastHostId || !lastHostText || spokenId.current === lastHostId) return;
    if (!readAloud || !speechUnlocked()) {
      spokenId.current = lastHostId;
      return;
    }
    if (lastHostAudio || !view.aiVoice) {
      spokenId.current = lastHostId;
      speak(lastHostText, lastHostAudio);
      return;
    }
    const fallback = setTimeout(() => {
      if (spokenId.current === lastHostId) return;
      spokenId.current = lastHostId;
      speak(lastHostText, null);
    }, 8000);
    return () => clearTimeout(fallback);
  }, [lastHostId, lastHostText, lastHostAudio, readAloud, speak, view.aiVoice]);

  // Keep the screen on for the whole chat, so it doesn't go dark mid-answer.
  useWakeLock(true, mic.listening);

  const answered = view.messages.filter((m) => m.role === "guest").length;

  return (
    <div className="space-y-4 pb-48">
      <div className="flex items-center justify-between gap-3">
        <p className="text-base text-muted">
          {view.group.name} · question {Math.min(answered + 1, answered + view.answersLeft)} of about{" "}
          {answered + view.answersLeft}
        </p>
        {speaker.supported && (
          <button
            type="button"
            aria-pressed={speaker.enabled}
            onClick={() => speaker.setEnabled(!speaker.enabled)}
            className="min-h-12 shrink-0 rounded-full border border-line bg-card px-4 text-base font-medium"
          >
            {speaker.enabled ? "🔊 Voice on" : "🔇 Voice off"}
          </button>
        )}
      </div>
      {view.messages.map((m) => (
        <div key={m._id} className={m.role === "host" ? "mr-6 space-y-2" : "ml-10"}>
          <div
            className={
              m.role === "host"
                ? "whitespace-pre-wrap rounded-2xl rounded-tl-sm border border-line bg-card px-5 py-4 text-xl leading-relaxed"
                : "whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-accent px-5 py-4 text-lg text-white"
            }
          >
            {m.text}
          </div>
          {speaker.supported && m._id === lastHost?._id && !view.hostTyping && (
            <button
              type="button"
              onClick={() => {
                unlockSpeech();
                if (speaker.speaking) speaker.stop();
                else speaker.speak(m.text, m.audioUrl);
              }}
              className="min-h-12 px-2 text-lg font-medium text-accent underline underline-offset-4"
            >
              {speaker.speaking ? "■ Stop reading" : "🔊 Hear again"}
            </button>
          )}
        </div>
      ))}
      {view.hostTyping && (
        <div className="mr-6 flex items-center gap-2 rounded-2xl border border-line bg-card px-5 py-5" aria-label="Holly is typing">
          <Dots />
        </div>
      )}
      {view.hostError && (
        <Card className="space-y-3">
          <p className="text-lg">Sorry, I had a hiccup on my end. Your answer is saved.</p>
          <Button className="w-full" onClick={() => run(() => retry({ token }))}>
            Try again
          </Button>
        </Card>
      )}
      <div ref={bottom} />

      <form
        className="fixed inset-x-0 bottom-0 border-t border-line bg-paper/95 px-5 py-4 backdrop-blur"
        onSubmit={(e) => {
          e.preventDefault();
          mic.stop();
          unlockSpeech();
          const t = text;
          run(async () => {
            await send({ token, text: t });
            setText("");
          });
        }}
      >
        <div className="mx-auto max-w-xl space-y-3">
          <ErrorNote error={error ?? mic.error} />
          <StatusStrip
            listening={mic.listening}
            transcribing={mic.working}
            thinking={view.hostTyping}
            speaking={speaker.speaking}
            level={mic.level}
            seconds={mic.seconds}
          />
          <textarea
            className={`${inputClass} min-h-24 ${mic.listening ? "border-red-500" : ""}`}
            placeholder={
              mic.listening
                ? "Listening… tap Stop when you're done."
                : mic.working
                  ? "Writing down what you said…"
                  : mic.supported
                    ? "Type, or tap Talk…"
                    : "Type your answer…"
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={locked}
            readOnly={mic.listening || mic.working}
            aria-label="Your answer"
          />
          <div className="flex items-center gap-3">
            {mic.supported && (
              <Button
                type="button"
                variant="primary"
                aria-pressed={mic.listening}
                disabled={locked || mic.working}
                onClick={() => {
                  if (mic.listening) return mic.stop();
                  speaker.stop(); // don't let the mic hear the app talking
                  unlockSpeech();
                  mic.start();
                }}
                className={mic.listening ? "!bg-red-600 animate-pulse" : "!bg-leaf"}
              >
                {mic.listening ? "■ Stop" : mic.working ? "…" : "🎤 Talk"}
              </Button>
            )}
            <Button
              type="submit"
              className="flex-1"
              disabled={busy || !text.trim() || locked || mic.listening || mic.working}
            >
              Send
            </Button>
            {answered >= 2 && (
              <Button
                type="button"
                variant="plain"
                disabled={busy || view.hostTyping}
                onClick={() => {
                  if (confirm("Finish now and see your summary?")) run(() => finish({ token }));
                }}
              >
                I&apos;m done
              </Button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

function Dots() {
  return (
    <span className="inline-flex items-center gap-1.5" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="be-dot h-2.5 w-2.5 rounded-full bg-muted" style={{ animationDelay: `${i * 0.18}s` }} />
      ))}
    </span>
  );
}

function clock(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** One clear line saying what's happening right now: listening, writing it down, thinking, or talking. */
function StatusStrip({
  listening,
  transcribing,
  thinking,
  speaking,
  level,
  seconds,
}: {
  listening: boolean;
  transcribing: boolean;
  thinking: boolean;
  speaking: boolean;
  level: number;
  seconds: number;
}) {
  let body: React.ReactNode = null;
  let tone = "border-line bg-card text-ink";
  if (listening) {
    tone = "border-red-300 bg-red-50 text-red-800";
    body = (
      <>
        <span className="relative flex h-4 w-4 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-60" />
          <span className="relative inline-flex h-4 w-4 rounded-full bg-red-600" />
        </span>
        <span className="font-semibold">Listening</span>
        <span className="tabular-nums">{clock(seconds)}</span>
        <span className="flex h-7 flex-1 items-center justify-end gap-1" aria-hidden>
          {[0.55, 0.85, 1, 0.75, 0.5, 0.9, 0.65].map((w, i) => (
            <span
              key={i}
              className="w-1.5 rounded-full bg-red-500 transition-[height] duration-75"
              style={{ height: `${Math.max(12, Math.min(100, level * w * 100 + (level > 0.03 ? 10 : 0)))}%` }}
            />
          ))}
        </span>
      </>
    );
  } else if (transcribing) {
    tone = "border-amber-300 bg-amber-50 text-amber-900";
    body = (
      <>
        <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-[3px] border-amber-300 border-t-amber-700" />
        <span className="font-semibold">Writing down what you said…</span>
      </>
    );
  } else if (thinking) {
    body = (
      <>
        <Dots />
        <span className="font-semibold text-muted">Holly is thinking…</span>
      </>
    );
  } else if (speaking) {
    tone = "border-leaf/40 bg-leaf/10 text-leaf";
    body = (
      <>
        <span className="flex h-6 items-center gap-1" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="be-bar w-1.5 rounded-full bg-leaf" style={{ animationDelay: `${i * 0.15}s` }} />
          ))}
        </span>
        <span className="font-semibold">Holly is talking</span>
        <span className="text-base opacity-80">· tap Talk to answer any time</span>
      </>
    );
  }
  if (!body) return null;
  return (
    <div role="status" aria-live="polite" className={`flex min-h-12 items-center gap-3 rounded-xl border px-4 py-2 text-lg ${tone}`}>
      {body}
    </div>
  );
}

function Review({ view, token }: { view: View; token: string }) {
  const approve = useMutation(api.members.approveSynopsis);
  const startOver = useMutation(api.members.startOver);
  const { busy, error, run } = useAction();
  const [synopsis, setSynopsis] = useState(view.synopsis);
  const [hints, setHints] = useState(view.giftHints);

  return (
    <div className="space-y-6">
      <Title>Here&apos;s what your gift-giver will see</Title>
      <p className="text-lg text-muted">
        Change anything you like — take out anything you&apos;d rather not share. Nothing is shared until you approve.
      </p>
      <Card className="space-y-5">
        <Field label="About you">
          <textarea
            className={`${inputClass} min-h-56 leading-relaxed`}
            value={synopsis}
            placeholder="A few sentences about your year and what you enjoy."
            onChange={(e) => setSynopsis(e.target.value)}
          />
        </Field>
        <Field label="Gift clues" hint="Things you'd love, already have plenty of, or would rather not get.">
          <textarea
            className={`${inputClass} min-h-40 leading-relaxed`}
            value={hints}
            onChange={(e) => setHints(e.target.value)}
          />
        </Field>
        <ErrorNote error={error} />
        <Button
          className="w-full"
          disabled={busy || !synopsis.trim()}
          onClick={() => run(() => approve({ token, synopsis, giftHints: hints }))}
        >
          Looks good — share this
        </Button>
        <Button
          variant="plain"
          className="w-full"
          onClick={() => {
            if (confirm("Start the chat over? Your answers and this summary will be erased."))
              run(() => startOver({ token }));
          }}
        >
          Start the chat over
        </Button>
      </Card>
    </div>
  );
}

function Done({ view, token }: { view: View; token: string }) {
  const reopen = useMutation(api.members.reopenSynopsis);
  return (
    <div className="space-y-6">
      <Title>You&apos;re all set, {view.name}.</Title>
      <Card className="space-y-4">
        <p className="text-xl">
          Thanks! Once everyone&apos;s finished, names will be drawn. Come back to <strong>this same link</strong> to
          see who you&apos;re shopping for, with gift ideas between ${view.group.budgetMin} and ${view.group.budgetMax}.
        </p>
        <p className="text-base text-muted">Tip: bookmark this page or keep the message with your link.</p>
        {view.group.demo && <BackToOrganizer label="Demo: back to the organizer page to draw names" />}
        <Button variant="plain" onClick={() => reopen({ token })}>
          Edit my summary
        </Button>
      </Card>
    </div>
  );
}

function Giving({ view, token }: { view: View; token: string }) {
  const retry = useMutation(api.members.retryGifts);
  const g = view.giving;
  if (!g) return <Loading label="Names are drawn — check back in a moment." />;
  return (
    <div className="space-y-6">
      <p className="text-base font-semibold uppercase tracking-widest text-accent">{view.group.name}</p>
      <Title>You&apos;re giving a gift to {g.name}!</Title>
      <p className="text-lg text-muted">Keep it a secret. Budget: ${view.group.budgetMin}–${view.group.budgetMax}.</p>

      <Card className="space-y-4">
        <h2 className="font-serif text-2xl">About {g.name}</h2>
        <p className="whitespace-pre-wrap text-xl leading-relaxed">{g.synopsis}</p>
        {g.giftHints && <p className="whitespace-pre-wrap text-lg text-muted">{g.giftHints}</p>}
      </Card>

      <Card className="space-y-4">
        <h2 className="font-serif text-2xl">Gift ideas</h2>
        {!g.gifts || g.gifts.status === "working" ? (
          <p className="text-lg text-muted">Finding ideas and checking prices… this takes a minute or two.</p>
        ) : g.gifts.status === "error" ? (
          <div className="space-y-3">
            <p className="text-lg">{g.gifts.note}</p>
            <Button onClick={() => retry({ token })}>Try again</Button>
          </div>
        ) : (
          <ul className="space-y-4">
            {g.gifts.items.map((item, i) => (
              <li key={i} className="rounded-xl border border-line p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-xl font-semibold">{item.name}</p>
                  <p className="shrink-0 text-lg font-semibold text-leaf">~${item.priceUsd}</p>
                </div>
                <p className="mt-1 text-lg text-muted">{item.why}</p>
                {item.url && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-block text-lg text-accent underline underline-offset-4"
                  >
                    View{item.store ? ` at ${item.store}` : ""}
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-base text-muted">Prices are estimates. Double-check before buying.</p>
      </Card>
      {g.gifts?.status === "ready" && (
        <p className="text-center">
          <a href={`/m/${token}/email`} className="text-lg text-accent underline underline-offset-4">
            See this as the email {view.name} would get
          </a>
        </p>
      )}
      {view.group.demo && <BackToOrganizer label="Demo: back to the organizer page" />}
    </div>
  );
}

// Demo only: the organizer page remembers its link on this device so we can jump back.
function BackToOrganizer({ label }: { label: string }) {
  const [org, setOrg] = useState<string | null>(null);
  useEffect(() => {
    try {
      setOrg(localStorage.getItem("demoOrganizer"));
    } catch {
      /* storage unavailable */
    }
  }, []);
  if (!org) return null;
  return (
    <a href={`/o/${org}`} className="block text-center text-lg text-accent underline underline-offset-4">
      {label}
    </a>
  );
}
