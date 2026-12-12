"use client";

import { useMutation, useQuery } from "convex/react";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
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

  const isDemo = data?.group.demo ?? false;
  useEffect(() => {
    if (!isDemo) return;
    try {
      localStorage.setItem("demoOrganizer", token);
    } catch {
      /* storage unavailable */
    }
  }, [isDemo, token]);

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

      {group.demo ? (
        <Card className="space-y-2 border-accent/40 bg-amber-50">
          <h2 className="font-serif text-2xl">Demo mode</h2>
          <ol className="list-decimal space-y-1 pl-6 text-lg">
            <li>
              Tap <strong>Open page</strong> next to your name. Do the chat, or skip it with a sample profile.
            </li>
            <li>
              Come back here and tap <strong>Draw names</strong>.
            </li>
            <li>
              Open anyone&apos;s page to see who they drew and their gift ideas (about a minute), then{" "}
              <strong>View email</strong>.
            </li>
          </ol>
          <p className="text-base text-muted">In a real group you&apos;d never open other people&apos;s pages.</p>
        </Card>
      ) : (
      <Card className="space-y-3 border-accent/40 bg-amber-50">
        <p className="text-lg">
          <strong>Bookmark this page.</strong> It&apos;s your organizer link. It shows who&apos;s finished — not anyone&apos;s
          answers. Each person&apos;s link is private to them, so don&apos;t open other people&apos;s.
        </p>
        <OrganizerEmail token={token} email={group.organizerEmail} />
      </Card>
      )}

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
              {group.demo && (
                <div className="flex flex-wrap gap-3">
                  <a
                    href={`/m/${m.token}`}
                    className="flex min-h-14 flex-1 items-center justify-center rounded-xl bg-accent px-6 text-lg font-semibold text-white"
                  >
                    Open page
                  </a>
                  {drawn && (
                    <a
                      href={`/m/${m.token}/email`}
                      className="flex min-h-14 flex-1 items-center justify-center rounded-xl border-2 border-accent px-6 text-lg font-semibold text-accent"
                    >
                      View email
                    </a>
                  )}
                </div>
              )}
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

/** Shows where the organizer link was emailed, or asks for an address on older groups. */
function OrganizerEmail({ token, email }: { token: string; email: string | null }) {
  const save = useMutation(api.groups.setOrganizerEmail);
  const { busy, error, run } = useAction();
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(false);

  if (email && !editing) {
    return (
      <p className="text-base text-muted">
        We emailed this link to <strong className="text-ink">{email}</strong>. Lost it? Use &ldquo;Lost your organizer
        link?&rdquo; on the home page.{" "}
        <button type="button" className="text-accent underline underline-offset-4" onClick={() => setEditing(true)}>
          Change email
        </button>
      </p>
    );
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await save({ organizerToken: token, email: value });
          setEditing(false);
          setValue("");
        });
      }}
    >
      <Field
        label="Your email"
        hint={email ? undefined : "Add it so we can email you this link, and send it again if you lose it."}
      >
        <input
          className={inputClass}
          type="email"
          inputMode="email"
          autoComplete="email"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          required
        />
      </Field>
      <ErrorNote error={error} />
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Email me this link"}
        </Button>
        {email && (
          <Button type="button" variant="plain" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
