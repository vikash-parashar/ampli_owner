"use client";
import { motion } from "framer-motion";
import { useState } from "react";
import { ApiError } from "@/lib/api";
import { Brand } from "./shell";
import { useStore } from "./store";

export function Login() {
  const { signIn } = useStore();
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!key.trim()) return setError("Enter your owner key.");
    setBusy(true);
    try { await signIn(key); }
    catch (err) {
      const s = err instanceof ApiError ? err.status : 0;
      setError(s === 401 ? "That key doesn't match. Copy it again from your password manager." : s === 429 ? "Too many wrong tries today. Use the right key, or try again tomorrow." : (err as Error).message);
      setBusy(false);
    }
  };
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
        <Brand />
        <h1 className="mt-8 text-4xl font-bold tracking-tight">Sign in to see your numbers</h1>
        <form onSubmit={submit} className="mt-8" noValidate>
          <input type="text" name="username" autoComplete="username" value="owner" readOnly hidden />
          <label htmlFor="key" className="text-sm font-medium">Owner key</label>
          <input id="key" type="password" autoComplete="current-password" className="field mt-2" value={key} autoFocus
            aria-invalid={!!error} aria-describedby={error ? "key-error" : undefined}
            onChange={(e) => { setKey(e.target.value); setError(""); }} />
          {error && <p id="key-error" role="alert" className="mt-2 text-sm text-bad">{error}</p>}
          <button className="btn btn-solid mt-4 w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        <p className="mt-6 text-sm text-ink-muted">This browser stays signed in for 30 days.</p>
      </motion.div>
    </main>
  );
}
