"use client";
import {ProcessingIndicator} from "./processing-indicator";
import {useRightPanel} from "./use-right-panel";
import { GitHubIssueDrawer } from "./github-issue-drawer";

import { jiraTargetUrl } from "@/lib/external-links";
import { TargetLink } from "./target-link";
import { SourceIcon } from "./source-icon";
import { en } from "@/lib/i18n/en";
import { useEffect, useRef, useState } from "react";
import { ExpandedIssue } from "./expanded-issue";
import { SyncedIssueData } from "./synced-issue-data";
import { IssueReader } from "./issue-reader";
import { useSavedIssues } from "./use-saved-issues";
import { AdoIssueDrawer } from "./ado-issue-drawer";
import type { DashboardData, IssueDetail, WorkItem } from "@/lib/types";
import { issueFlags } from "@/lib/anomalies";
import { ageInDays } from "@/lib/insights";

/** Opens the right detail view for the item's source. */
export function IssueDrawer(props: { item: WorkItem; data: DashboardData; onClose: () => void }) {
  return props.item.source === "github" ? <GitHubIssueDrawer {...props}/> : props.item.source === "ado" && props.item.ado ? <AdoIssueDrawer {...props} /> : <JiraIssueDrawer {...props} />;
}

function JiraIssueDrawer({ item, data, onClose }: { item: WorkItem; data: DashboardData; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [key, setKey] = useState(item.key);
  const [detail, setDetail] = useState<IssueDetail | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<"overview" | "fields" | "history">("overview");
  const [revision, setRevision] = useState(0);
  const saved = useSavedIssues(JSON.stringify([data.mode, data.site, data.email]));
  useRightPanel(dialog,close);
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/issue/" + encodeURIComponent(key), { signal: abort.signal })
      .then(async (response) => {
        const body = await response.json() as IssueDetail & { error?: string };
        if (!response.ok) throw new Error(body.error ?? "Could not read this issue.");
        if (!abort.signal.aborted) setDetail(body);
      }).catch((cause: unknown) => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load this issue."); });
    return () => abort.abort();
  }, [key, revision]);
  const current = detail ?? { ...item, key, summary: key === item.key ? item.summary : "Opening issue…" };
  const destination = data.mode === "live" ? jiraTargetUrl(data.site,"issue",key) : null;
  return <dialog ref={dialog} onCancel={onClose} onClick={(event) => { if (event.target === dialog.current) onClose(); }} className="issue-drawer" aria-labelledby="drawer-title">
    <div className="drawer-surface">
      <header className="drawer-header">
        <div><SourceIcon source="jira" size={20}/><p className="text-[10px] font-semibold tracking-widest text-muted uppercase">{en.ui["Issue details"]}</p><h2 id="drawer-title" className="mt-1 font-mono text-sm font-semibold">{key}</h2></div>
        <button ref={close} type="button" onClick={onClose} className="icon-button" aria-label={en.ui["Close issue details"]}>{en.ui["×"]}</button>
      </header>
      <TargetLink key={key} href={destination} source="jira" />
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-6 py-3">
        {destination && <a className="primary-button" href={destination} target="_blank" rel="noopener noreferrer">{en.readOnly.openJira} ↗</a>}
        <button type="button" aria-pressed={saved.keys.includes(key)} onClick={() => setNotice(saved.toggle(key) ? "Saved issues updated." : "Browser storage is unavailable.")} className="ui-button">{saved.keys.includes(key) ? "★ Saved" : "☆ Save issue"}</button>
        {!destination && <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(key); setNotice("Copied to clipboard."); } catch { setNotice("Clipboard unavailable. Select the issue key above to copy it."); } }} className="ui-button">{en.ui["Copy "]}key</button>}
        <span role="status" className="text-xs text-muted">{notice}</span>
      </div>
      <div className="p-6 sm:p-8">
        {!detail && !error && <ProcessingIndicator>Loading the latest issue details…</ProcessingIndicator>}
        {error && <div role="alert" className="mb-5 rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}<button type="button" onClick={() => { setError(""); setRevision((value) => value + 1); }} className="ml-3 underline">{en.ui["Try again"]}</button></div>}
        <nav className="page-tabs drawer-tabs" aria-label={en.ui["Issue detail sections"]}>{([
          ["overview", "Overview"], ["fields", "Fields & files"], ["history", "Activity & time"],
        ] as const).filter(([id]) => data.mode === "live" || id === "overview").map(([id, label]) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}</nav>
        {tab === "history" && <SyncedIssueData key={"sync-" + key} issueKey={key} embedded />}
        {tab === "fields" && <ExpandedIssue key={"fields-" + key} issueKey={key} embedded />}
        {tab === "overview" && <div className="issue-overview-content">
        {(() => { const now = new Date(data.fetchedAt); const flags = issueFlags(current, now); const age = ageInDays(current.created, now), quiet = ageInDays(current.updated, now); return <div className="issue-health"><span className="issue-health-chip">{en.ui["🎂 "]}{age}{en.ui["d old"]}</span><span className="issue-health-chip">{quiet >= 7 ? "💤" : "⚡"}{en.ui[" updated "]}{quiet ? quiet + "d ago" : "today"}</span>{current.spentSeconds != null && current.estimateSeconds ? <span className="issue-health-chip">{en.ui["⏱️ "]}{Math.round((current.spentSeconds / current.estimateSeconds) * 100)}{en.ui["% of estimate used"]}</span> : null}{flags.length ? flags.map((flag) => <span key={flag.id} className={"issue-health-chip is-flag sev-" + flag.severity} title={flag.why}>{flag.emoji} {flag.title}</span>) : <span className="issue-health-chip is-ok">{en.ui["🌸 No warning signs"]}</span>}</div>; })()}
        <IssueReader item={current} detail={detail ?? undefined} site={data.site} live={data.mode === "live"} now={new Date(data.fetchedAt)} loading={!detail && !error} error={null} onOpen={(next) => { if (next === key) return; setDetail(null); setError(""); setNotice(""); setKey(next); setTab("overview"); }} />
        </div>}
      </div>
    </div>
  </dialog>;
}
