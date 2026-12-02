"use client";

import { useQuery } from "convex/react";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import { Loading } from "@/components/ui";

// Shows the email this person gets after the draw, built from the live group data.
export default function EmailPreview() {
  const { token } = useParams<{ token: string }>();
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const e = useQuery(api.demo.email, origin ? { token, origin } : "skip");
  const [height, setHeight] = useState(1400);

  if (!origin || e === undefined) return <Loading />;
  if (e === null) return <Loading label="This link isn't valid." />;
  if (e.state === "notDrawn") return <Loading label="Names haven't been drawn yet." />;
  if (e.state === "working") return <Loading label="Finding gift ideas… the email is ready when they are (about a minute)." />;

  return (
    <div className="space-y-4">
      <a href={`/m/${token}`} className="text-lg text-accent underline underline-offset-4">
        ← Back to the page
      </a>
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
        <div className="space-y-1 border-b border-line px-4 py-3 text-base">
          <p className="text-lg font-semibold">{e.subject}</p>
          <p className="text-muted">From: Beige Elephant</p>
          <p className="text-muted">To: {e.giver}</p>
        </div>
        <iframe
          title="Email preview"
          srcDoc={e.html}
          sandbox="allow-same-origin allow-popups"
          className="block w-full border-0"
          style={{ height }}
          onLoad={(ev) => {
            const doc = ev.currentTarget.contentDocument;
            if (doc) setHeight(doc.documentElement.scrollHeight + 16);
          }}
        />
      </div>
      <p className="text-center text-base text-muted">Preview only. Emails aren&apos;t sent yet.</p>
    </div>
  );
}
