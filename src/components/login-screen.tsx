"use client";

import { en } from "@/lib/i18n/en";
import { useState, type FormEvent } from "react";
import { Landing } from "./landing";
import { Entrance, Field } from "@/components/entrance";

type Props = {
  error: string | null;
  pending: boolean;
  onSignIn: (input: { email: string; password: string }) => void;
  onCreate: (input: { name: string; email: string; password: string }) => void;
  onPreview: () => void;
};

export function LoginScreen({ error, pending, onSignIn, onCreate, onPreview }: Props) {
  const [landing, setLanding] = useState(true);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const message = localError ?? error;

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      setLocalError("Enter a valid email.");
      return;
    }
    if (password.length < (creating ? 12 : 8)) {
      setLocalError("Use a unique passphrase of at least 12 characters.");
      return;
    }
    if (creating && name.trim().length === 0) {
      setLocalError("Enter your name.");
      return;
    }
    setLocalError(null);
    if (creating) onCreate({ name: name.trim(), email: nextEmail, password });
    else onSignIn({ email: nextEmail, password });
  }

  if (landing) return <Landing pending={pending} error={error} onPreview={onPreview} onSignIn={() => { setLanding(false); setCreating(false); }} onSignUp={() => { setLanding(false); setCreating(true); }} />;
  return (
    <Entrance
      eyebrow={en.ui["Your Jira + Azure DevOps workspace"]}
      title={<>{en.ui["All your work."]}<br /><span className="text-pine">{en.ui["One clear view."]}</span></>}
      lede={en.ui["Bring priorities, sprint health, and your team’s work into one clear view."]}
    >
      <form onSubmit={submit} className="rounded-[32px] border border-line bg-card px-7 py-8 shadow-[0_40px_80px_-56px_rgba(28,25,21,0.85)] sm:px-9">
        <h2 className="font-display text-4xl font-medium tracking-tight">{creating ? "Create your account" : "Welcome back"}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {creating ? "Free to use. Connect Jira or Azure DevOps after signing up." : "Enter your details to access your workspace."}
        </p>
        {creating ? (
          <Field label={en.ui["Name"]} id="name" autoComplete="name" value={name} onChange={setName} placeholder={en.ui["Your name"]} />
        ) : null}
        <Field label={en.ui["Email"]} id="email" type="email" autoComplete="username" value={email} onChange={setEmail} placeholder={en.ui["you@company.com"]} />
        <label className="mt-5 block" htmlFor="password">
          <span className="text-[11px] tracking-[0.18em] text-muted uppercase">{en.ui["Password"]}</span>
          <span className="mt-2 flex rounded-2xl border border-line bg-[#fffcf8]">
            <input
              placeholder={en.ui["Enter your password"]}
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete={creating ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full bg-transparent px-4 py-3.5 text-[15px] outline-none"
            />
            <button type="button" className="px-4 text-[11px] tracking-[0.14em] text-muted uppercase" onClick={() => setShowPassword((value) => !value)}>
              {showPassword ? "Hide" : "Show"}
            </button>
          </span>
        </label>
        {creating && <p className="mt-3 text-xs text-muted">{en.ui["Use 12–200 characters and a unique passphrase. Avoid passwords exposed in breaches; a password manager can suggest one."]}</p>}
        {message ? (
          <p role="alert" className="mt-5 rounded-2xl border border-copper/25 bg-[#f8efe8] px-4 py-3 text-sm text-copper-deep">
            {message}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={pending}
          className="mt-7 flex h-12 w-full items-center justify-center rounded-xl bg-ink text-sm text-paper hover:bg-pine disabled:opacity-60"
        >
          {pending ? "Opening…" : creating ? "Create account" : "Sign in"}
        </button>
        <button
          type="button"
          className="mt-4 w-full text-sm text-pine"
          onClick={() => {
            setCreating((value) => !value);
            setLocalError(null);
          }}
        >
          {creating ? "Already have an account? Sign in" : "New here? Create an account"}
        </button>
      </form>
      <button type="button" onClick={onPreview} disabled={pending} className="mt-5 w-full rounded-xl border border-line px-5 py-3.5 text-sm text-muted hover:bg-white hover:text-ink">{en.ui["Explore a sample workspace →"]}</button>
    </Entrance>
  );
}
