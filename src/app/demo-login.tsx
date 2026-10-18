"use client";

import { FormEvent, useState } from "react";

export function DemoLogin() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/demo-login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "judge@mandate.local" }),
      });
      if (!response.ok) throw new Error("Demo sign-in failed. Please try again.");
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Demo sign-in failed. Please try again.");
      setPending(false);
    }
  }

  return (
    <form onSubmit={signIn} className="login-form">
      <button type="submit" disabled={pending}>{pending ? "Signing in…" : "Enter demo"}</button>
      <p className="hint">Uses a fixed local demo identity. No account details are collected.</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </form>
  );
}
