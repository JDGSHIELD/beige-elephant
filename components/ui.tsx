"use client";

import { ConvexError } from "convex/values";
import { useState } from "react";

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-card p-6 shadow-sm ${className}`}>
      {children}
    </section>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return <h1 className="font-serif text-3xl leading-tight">{children}</h1>;
}

export function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "plain" }) {
  const styles =
    variant === "primary"
      ? "bg-accent text-white hover:bg-accent-dark disabled:opacity-50"
      : "bg-transparent text-accent underline underline-offset-4 hover:text-accent-dark";
  return (
    <button
      {...props}
      className={`min-h-14 rounded-xl px-6 text-lg font-semibold transition ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="block text-lg font-medium">{label}</span>
      {hint && <span className="block text-base text-muted">{hint}</span>}
      {children}
    </label>
  );
}

export const inputClass =
  "w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-lg focus:border-accent focus:outline-none";

export function errorText(e: unknown): string {
  if (e instanceof ConvexError) return String(e.data);
  return "Something went wrong. Please try again.";
}

/** Run an async action, tracking busy + friendly error state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-lg text-red-800">
      {error}
    </p>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <p className="py-10 text-center text-lg text-muted">{label}</p>;
}
