"use client";

import { useMutation, useQuery } from "convex/react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button, Card, ErrorNote, Field, Loading, Title, inputClass, useAction } from "@/components/ui";

const STATUS: Record<string, { label: string; tone: string }> = {
  invited: { label: "Not started", tone: "bg-stone-100 text-stone-700" },
  interviewing: { label: "Chatting", tone: "bg-amber-100 text-amber-800" },
  summarizing: { label: "Chatting", tone: "bg-amber-100 text-amber-800" },
  review: { label: "Checking summary", tone: "bg-amber-100 text-amber-800" },
  approved: { label: "Ready", tone: "bg-green-100 text-green-800" },
};

export default function OrganizerPage() {
  const { token } = useParams<{ token: string }>();
  const data = useQuery(api.groups.organizerView, { organizerToken: token });
  const addMember = useMutation(api.groups.addMember);
  const removeMember = useMutation(api.groups.removeMember);
  const updateMember = useMutation(api.groups.updateMember);
  const draw = useMutation(api.groups.drawNames);
  const add = useAction();
  const drawing = useAction();
  const [name, setName] = useState("");
  const [household, setHousehold] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);

  if (data === undefined) return <Loading />;
  if (data === null) return <Loading label="This organizer link isn't valid." />;
  const { group, members } = data;
  const drawn = group.status === "drawn";
  const ready = members.filter((m) => m.status === "approved").length;

  const share = async (m: { name: string; token: string }) => {
    const url = `${window.location.origin}/m/${m.token}`;
    const text = `Hi ${m.name}! Here's your private link for the ${group.name} gift exchange. It's a short friendly chat — tap to start:`;
    if (navigator.share) {
      try {
        await navigator.share({ title: group.name, text, url });
        return;
      } catch {
        /* user cancelled; fall through to copy */
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(m.token);
      setTimeout(() => setCopied(null), 2500);
    } catch {
      setShown(m.token); // no share sheet or clipboard: show the link to copy by hand
    }
  };

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <p className="text-base font-semibold uppercase tracking-widest text-accent">Organizer</p>
        <Title>{group.name}</Title>
        <p className="text-lg text-muted">
          ${group.budgetMin}–${group.budgetMax}
          {group.exchangeDate ? ` · ${group.exchangeDate}` : ""}
        </p>
      </header>

      <Card className="border-accent/40 bg-amber-50">
        <p className="text-lg">
          <strong>Bookmark this page.</strong> It&apos;s your organizer link. It shows who&apos;s finished — not anyone&apos;s
          answers. Each person&apos;s link is private to them, so don&apos;t open other people&apos;s.
        </p>
      </Card>

      {!drawn && (
        <Card>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              add.run(async () => {
                await addMember({ organizerToken: token, name, household: household || undefined });
                setName("");
              });
            }}
          >
            <h2 className="font-serif text-2xl">Add people</h2>
            <p className="text-base text-muted">Add yourself too if you&apos;re taking part.</p>
            <Field label="Name">
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required />
            </Field>
            <Field label="Household (optional)" hint="People with the same household won't draw each other.">
              <input
                className={inputClass}
                value={household}
                placeholder="e.g. Joe & Sam"
                onChange={(e) => setHousehold(e.target.value)}
              />
            </Field>
            <ErrorNote error={add.error} />
            <Button type="submit" disabled={add.busy} className="w-full">
              Add person
            </Button>
          </form>
        </Card>
      )}

      <Card>
        <h2 className="mb-1 font-serif text-2xl">People ({members.length})</h2>
        <p className="mb-4 text-base text-muted">
          Send each person their own link by text or email. {ready} of {members.length} ready.
        </p>
        <ul className="divide-y divide-line">
          {members.map((m) => (
            <li key={m._id} className="space-y-3 py-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xl font-semibold">{m.name}</p>
                  {!drawn ? (
                    <button
                      className="text-base text-muted underline"
                      onClick={() => {
                        const h = prompt(`Household for ${m.name}`, m.household ?? "");
                        if (h !== null)
                          updateMember({ organizerToken: token, memberId: m._id as Id<"members">, household: h });
                      }}
                    >
                      {m.household ? `Household: ${m.household}` : "Set household"}
                    </button>
                  ) : (
                    m.household && <p className="text-base text-muted">Household: {m.household}</p>
                  )}
                </div>
                <span className={`rounded-full px-3 py-1 text-base ${STATUS[m.status].tone}`}>
                  {STATUS[m.status].label}
                </span>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button onClick={() => share(m)} className="flex-1">
                  {copied === m.token ? "Copied!" : "Send link"}
                </Button>
                {!drawn && (
                  <Button
                    variant="plain"
                    onClick={() => {
                      if (confirm(`Remove ${m.name}? Their answers will be deleted.`))
                        removeMember({ organizerToken: token, memberId: m._id as Id<"members"> });
                    }}
                  >
                    Remove
                  </Button>
                )}
              </div>
              {shown === m.token ? (
                <input
                  readOnly
                  aria-label={`Link for ${m.name}`}
                  className={inputClass}
                  value={`${window.location.origin}/m/${m.token}`}
                  onFocus={(e) => e.currentTarget.select()}
                />
              ) : (
                <button
                  type="button"
                  className="text-base text-muted underline"
                  onClick={() => setShown(m.token)}
                >
                  Show link to copy
                </button>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        {drawn ? (
          <p className="text-lg">
            <strong>Names are drawn.</strong> Everyone can open their same link to see who they&apos;re shopping for
            and gift ideas.
          </p>
        ) : (
          <div className="space-y-4">
            <h2 className="font-serif text-2xl">Draw names</h2>
            <p className="text-lg text-muted">
              When everyone shows &ldquo;Ready&rdquo;, draw names. It&apos;s secret — this page won&apos;t show who got who.
            </p>
            <ErrorNote error={drawing.error} />
            <Button
              className="w-full"
              disabled={drawing.busy || members.length < 3}
              onClick={() => {
                if (confirm("Draw names now? This can't be undone."))
                  drawing.run(() => draw({ organizerToken: token }));
              }}
            >
              Draw names
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
