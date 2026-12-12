"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { Button, Card, ErrorNote, Field, Title, inputClass, useAction } from "@/components/ui";

export default function RecoverPage() {
  const recover = useMutation(api.groups.recoverLink);
  const { busy, error, run } = useAction();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  return (
    <div className="space-y-6">
      <Title>Lost your organizer link?</Title>
      <Card>
        {sent ? (
          <div className="space-y-3">
            <p className="text-lg">
              If <strong>{email}</strong> organizes any groups, we&apos;ve sent the links there. It can take a minute or
              two; check your spam folder too.
            </p>
            <Button type="button" variant="plain" onClick={() => setSent(false)}>
              Try a different email
            </Button>
          </div>
        ) : (
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await recover({ email });
                setSent(true);
              });
            }}
          >
            <Field label="Your email" hint="The one you used when you started the group.">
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
              {busy ? "Sending…" : "Email me my link"}
            </Button>
          </form>
        )}
      </Card>
      <p className="text-center text-lg">
        <a className="text-accent underline underline-offset-4" href="/">
          Back to the home page
        </a>
      </p>
    </div>
  );
}
