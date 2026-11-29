"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import { useState } from "react";

export function Providers({ children }: { children: React.ReactNode }) {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  const [client] = useState(() => (url ? new ConvexReactClient(url) : null));
  if (!client) {
    return (
      <div className="p-6 text-lg">
        Setup needed: <code>NEXT_PUBLIC_CONVEX_URL</code> isn&apos;t set. See the README.
      </div>
    );
  }
  return <ConvexProvider client={client}>{children}</ConvexProvider>;
}
