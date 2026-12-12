"use client";

import { useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { Button, Card, ErrorNote, Field, Title, inputClass, useAction } from "@/components/ui";

export default function Home() {
  const create = useMutation(api.groups.create);
  const startDemo = useMutation(api.demo.start);
  const demo = useAction();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [name, setName] = useState("");
  const [min, setMin] = useState("25");
  const [max, setMax] = useState("50");
  const [date, setDate] = useState("");
  const [email, setEmail] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const token = await create({
        name,
        budgetMin: Number(min) || 0,
        budgetMax: Number(max) || 0,
        exchangeDate: date || undefined,
        organizerEmail: email,
      });
      router.push(`/o/${token}`);
    });
  };

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="text-base font-semibold uppercase tracking-widest text-accent">Beige Elephant</p>
        <Title>Gift exchanges where the gifts actually fit.</Title>
        <p className="text-lg text-muted">
          Everyone in your group has a short, friendly chat about their year and what they love. Names get drawn
          in secret, and each giver gets a summary of their person plus gift ideas in your price range.
        </p>
      </header>

      <Card className="space-y-3 border-accent/40 bg-amber-50">
        <h2 className="font-serif text-2xl">See how it works</h2>
        <p className="text-lg text-muted">
          A practice group with three sample people already done. You do the chat (or skip it), draw names, then see
          each person&apos;s gift page and email.
        </p>
        <ErrorNote error={demo.error} />
        <Button
          className="w-full"
          disabled={demo.busy}
          onClick={() => demo.run(async () => router.push(`/o/${await startDemo({})}`))}
        >
          {demo.busy ? "Setting up…" : "Try a demo"}
        </Button>
      </Card>

      <Card>
        <form onSubmit={submit} className="space-y-5">
          <h2 className="font-serif text-2xl">Start a group</h2>
          <Field label="Group name" hint='For example "Smith Family 2026"'>
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Min ($)">
              <input className={inputClass} inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} />
            </Field>
            <Field label="Max ($)">
              <input className={inputClass} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} />
            </Field>
          </div>
          <Field label="Exchange date (optional)">
            <input className={inputClass} value={date} placeholder="Dec 24" onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Your email" hint="We'll send you your organizer link, so you can always get back to your group.">
            <input
              className={inputClass}
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
          <ErrorNote error={error} />
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Creating…" : "Create group"}
          </Button>
        </form>
      </Card>

      <p className="text-center text-lg">
        <a className="text-accent underline underline-offset-4" href="/recover">
          Lost your organizer link?
        </a>
      </p>

      <p className="text-center text-base text-muted">
        Open source on{" "}
        <a className="underline" href="https://github.com/JDGSHIELD/beige-elephant">
          GitHub
        </a>
        .
      </p>
    </div>
  );
}
