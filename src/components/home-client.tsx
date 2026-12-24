"use client";

import { en } from "@/lib/i18n/en";
import { useCallback, useEffect, useRef, useState } from "react";
import { DashboardView } from "@/components/dashboard-view";
import { KeyScreen } from "@/components/key-screen";
import { LoginScreen } from "@/components/login-screen";
import type { DashboardData } from "@/lib/types";
import type { SourceFilter } from "@/lib/sources";
import type {WorkspaceProfile} from "@/lib/workspace-profile";

export type AccountCard = { name: string; email: string;workspaceSources?:import("@/lib/workspace-sources").WorkspaceSources };

type AuthPayload = {
  account?: AccountCard;
  dashboard?: DashboardData;
  needsKey?: boolean;
  unavailable?: boolean;
  error?: string;
};

type Props = {
  view: "login" | "key" | "desk" | "down";
  account: AccountCard | null;
  initial: DashboardData | null;
  initialError?: string | null;
  initialSource?: SourceFilter;
  initialProfile?:WorkspaceProfile|null;
};

export function HomeClient({ view, account, initial, initialError = null, initialSource = "all",initialProfile }: Props) {
  const [screen, setScreen] = useState(view);
  const [person, setPerson] = useState(account);
  const [data, setData] = useState(initial);
  const [error, setError] = useState(initialError);
  const [pending, setPending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshRequest = useRef<AbortController | null>(null);
  const retryCount = useRef(0);

  async function authenticate(url: string, body: unknown) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Folio-Action": "1" },
        body: JSON.stringify(body),
      });
      const json = (await response.json()) as AuthPayload;
      if (!response.ok) {
        setError(json.error ?? "Could not sign in.");
        return;
      }
      if (json.account) setPerson(json.account);
      if (json.dashboard) {
        setData(json.dashboard);
        setScreen("desk");
        setError(null);
        return;
      }
      if (json.unavailable) {
        setScreen("down");
        setError(json.error ?? "Folio could not reach Jira.");
        return;
      }
      setScreen("key");
      setError(json.error ?? null);
    } catch {
      setError("Could not reach Folio. Check that the app is still running.");
    } finally {
      setPending(false);
    }
  }

  async function preview() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/preview", { method: "POST", headers: { "X-Folio-Action": "1" } });
      const json = (await response.json()) as DashboardData & { error?: string };
      if (!response.ok) {
        setError(json.error ?? "Could not open the sample desk.");
        return;
      }
      setPerson(null);
      setData(json);
      setScreen("desk");
    } catch {
      setError("Could not reach Folio. Check that the app is still running.");
    } finally {
      setPending(false);
    }
  }

  const refresh = useCallback(async (fresh=true) => {
    if (refreshRequest.current) return;
    const controller = new AbortController();
    refreshRequest.current = controller;
    setRefreshing(true);
    try {
      const response = await fetch("/api/dashboard"+(fresh?"?fresh=1":""), { signal:controller.signal });
      const json = (await response.json()) as DashboardData & { error?: string; needsKey?: boolean };
      if (controller.signal.aborted) return;
      if (response.status === 401 && json.needsKey) {
        setData(null);
        setScreen("key");
        setError(json.error ?? null);
        return;
      }
      if (response.status === 401) {
        setPerson(null);
        setData(null);
        setScreen("login");
        setError(json.error ?? null);
        return;
      }
      if (!response.ok) {
        setScreen(current => current === "desk" ? current : "down");
        setError(json.error ?? "Could not refresh.");
        return;
      }
      setError(null);
      setData(json);
      setScreen("desk");
    } catch {
      if (!controller.signal.aborted) setError("Could not refresh just now. Your last view is still available; Folio will retry.");
    } finally {
      if (refreshRequest.current === controller) {refreshRequest.current = null;setRefreshing(false);}
    }
  }, []);

  useEffect(() => {
    const failedRead = data?.sources?.status?.some(entry => ["error","stale"].includes(entry.health) && !["auth","permission"].includes(entry.errorKind ?? ""));
    if (screen !== "desk" || data?.mode !== "live" || (!error && !failedRead)) { retryCount.current = 0; return; }
    if (refreshing) return;
    const retry = () => { if (document.visibilityState === "visible") { retryCount.current++; void refresh(); } };
    const timer = window.setTimeout(retry, Math.min(30_000 * 2 ** retryCount.current,120_000));
    document.addEventListener("visibilitychange",retry);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange",retry); };
  }, [data,error,screen,refresh,refreshing]);
  useEffect(()=>{
    if(screen!=="desk"||data?.mode!=="live")return;
    const check=()=>{if(document.visibilityState==="visible"&&navigator.onLine!==false)void refresh(false);};
    const timer=window.setInterval(check,120_000);
    document.addEventListener("visibilitychange",check);window.addEventListener("online",check);
    return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",check);window.removeEventListener("online",check);};
  },[screen,data?.mode,refresh]);
  useEffect(() => () => refreshRequest.current?.abort(),[]);

  async function signOut() {
    refreshRequest.current?.abort();
    await fetch("/api/session", { method: "DELETE", headers: { "X-Folio-Action": "1" } });
    setPerson(null);
    setData(null);
    setError(null);
    setScreen("login");
  }

  async function changeKey() {
    refreshRequest.current?.abort();
    await fetch("/api/connect", { method: "DELETE", headers: { "X-Folio-Action": "1" } });
    setData(null);
    setError(null);
    setScreen("key");
  }

  if (screen === "desk" && data) {
    return (
      <DashboardView
        data={data}
        initialSource={initialSource}
        initialProfile={person?.email===account?.email||data.mode==="sample"?initialProfile:undefined}
        accountEmail={person?.email}
        accountName={person?.name ?? null}
        refreshing={refreshing}
        error={error}
        onWorkspaceChanged={()=>{refreshRequest.current?.abort();refreshRequest.current=null;void refresh();}}
        onRefresh={() => void refresh()}
        onSignOut={() => void signOut()}
        onChangeKey={data.mode === "live" ? () => void changeKey() : undefined}
      />
    );
  }

  if (screen === "down") {
    return (
      <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
        <p className="font-display text-5xl tracking-tight">{en.ui["Jira is quiet right now."]}</p>
        <p role="alert" className="mt-4 text-muted">
          {error}
        </p>
        <div className="mt-8 flex gap-3">
          <button type="button" onClick={() => void refresh()} className="rounded-full bg-ink px-5 py-3 text-sm text-paper">
            {refreshing ? "Trying again…" : "Try again"}
          </button>
          <button type="button" onClick={() => void signOut()} className="rounded-full border border-line px-5 py-3 text-sm">{en.ui["Sign out"]}</button>
        </div>
      </div>
    );
  }

  if (screen === "key" && person) {
    return (
      <KeyScreen
        initialSources={person.workspaceSources}
        name={person.name}
        email={person.email}
        error={error}
        pending={pending}
        onSignOut={() => void signOut()}
        onSubmit={(input) => void authenticate("/api/connect", input)}
      />
    );
  }

  return (
    <LoginScreen
      error={error}
      pending={pending}
      onSignIn={(input) => void authenticate("/api/login", input)}
      onCreate={(input) => void authenticate("/api/register", input)}
      onPreview={() => void preview()}
    />
  );
}
