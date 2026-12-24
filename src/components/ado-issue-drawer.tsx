"use client";
import {ProcessingIndicator} from "./processing-indicator";
import {useRightPanel} from "./use-right-panel";
import { issueTargetUrl } from "@/lib/external-links";
import { TargetLink } from "./target-link";
import { SourceIcon } from "./source-icon";
import { isBlockedWork } from "@/lib/work-presentation";
import { en } from "@/lib/i18n/en";
import { useEffect, useRef, useState } from "react";
import type { DashboardData, WorkItem } from "@/lib/types";
import type { ExplorerRow } from "@/lib/workspace-model";
import { issueFlags } from "@/lib/anomalies";
import { ageInDays, dueLabel } from "@/lib/insights";
import { ActivityStory } from "./activity-story";
import { Avatar, typeEmoji } from "./visuals";
import { useSavedIssues } from "./use-saved-issues";

const hours = (seconds: number | null | undefined) => seconds == null ? "—" : Math.round((seconds / 3600) * 10) / 10 + "h";

export function AdoIssueDrawer({ item, data, onClose }: { item: WorkItem; data: DashboardData; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState<"overview" | "history">("overview");
  const [history, setHistory] = useState<{ rows: ExplorerRow[] | null; error: string }>({ rows: null, error: "" });
  const saved = useSavedIssues(JSON.stringify([data.mode, data.site, data.email]));
  const ref = item.ado!;
  const destination = issueTargetUrl(item);
  const now = new Date(data.fetchedAt);
  useRightPanel(dialog,close);
  useEffect(() => {
    if (tab !== "history" || history.rows) return;
    const abort = new AbortController();
    fetch("/api/ado?" + new URLSearchParams({ action: "history", org: ref.org, project: ref.project, id: String(ref.id) }), { signal: abort.signal }).then(async (response) => {
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "Could not load the history.");
      if (!abort.signal.aborted) setHistory({ rows: body.rows, error: "" });
    }).catch((cause) => { if (!abort.signal.aborted) setHistory({ rows: null, error: cause instanceof Error ? cause.message : "Could not load the history." }); });
    return () => abort.abort();
  }, [tab, history.rows, ref.org, ref.project, ref.id]);
  const flags = issueFlags(item, now);
  const facts: [string, React.ReactNode][] = [
    ["Assigned to", <span key="a" className="kanban-owner"><Avatar name={item.assignee} size={22} />{item.assignee ?? "Unassigned"}</span>],
    ["Created by", item.reporter ?? "—"], ["Sprint", ref.iteration || "—"], ["Area", ref.area || "—"],
    ["Priority", item.priority], ["Due", item.due ? dueLabel(item.due, now) : "—"],
    ["Story points", item.storyPoints ?? "—"], ["Original / completed / remaining", `${hours(item.estimateSeconds)} / ${hours(item.spentSeconds)} / ${hours(item.remainingSeconds)}`],
  ];
  return <dialog ref={dialog} onCancel={onClose} onClick={(event) => { if (event.target === dialog.current) onClose(); }} className="issue-drawer" aria-labelledby="ado-drawer-title">
    <div className="drawer-surface">
      <header className="drawer-header">
        <div><SourceIcon source="ado" size={20}/><p className="text-[10px] font-semibold tracking-widest text-muted uppercase">{en.ui["Azure DevOps · "]}{ref.org}</p><h2 id="ado-drawer-title" className="mt-1 font-mono text-sm font-semibold">{item.type} {ref.id}</h2></div>
        <button ref={close} type="button" onClick={onClose} className="icon-button" aria-label={en.ui["Close work item details"]}>{en.ui["×"]}</button>
      </header>
      <TargetLink href={destination} source="ado" />
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-6 py-3">
        {destination && <a className="primary-button" href={destination} target="_blank" rel="noopener noreferrer">{en.ui["Open in Azure DevOps ↗"]}</a>}
        <button type="button" aria-pressed={saved.keys.includes(item.key)} onClick={() => saved.toggle(item.key)} className="ui-button">{saved.keys.includes(item.key) ? "★ Saved" : "☆ Save"}</button>
      </div>
      <div className="p-6 sm:p-8">
        <nav className="page-tabs drawer-tabs" aria-label={en.ui["Work item sections"]}><button type="button" aria-pressed={tab === "overview"} onClick={() => setTab("overview")}>{en.ui["Overview"]}</button><button type="button" aria-pressed={tab === "history"} onClick={() => setTab("history")}>{en.ui["History story"]}</button></nav>
        {tab === "overview" ? <div className="issue-overview-content">
          <div className="issue-health"><span className="issue-health-chip">{en.ui["🎂 "]}{ageInDays(item.created, now)}{en.ui["d old"]}</span><span className="issue-health-chip">{ageInDays(item.updated, now) >= 7 ? "💤" : "⚡"}{en.ui[" updated "]}{ageInDays(item.updated, now) ? ageInDays(item.updated, now) + "d ago" : "today"}</span>{flags.length ? flags.map((flag) => <span key={flag.id} className={"issue-health-chip is-flag sev-" + flag.severity} title={flag.why}>{flag.emoji} {flag.title}</span>) : <span className="issue-health-chip is-ok">{en.ui["🌸 No warning signs"]}</span>}</div>
          <p className="text-xs font-semibold tracking-widest text-copper uppercase">{ref.project}{en.ui[" · "]}<span aria-hidden="true">{typeEmoji(item.type)}</span> {item.type}</p>
          <h3>{item.summary}</h3>
          <p className="mt-3"><span className={"status-badge status-" + (isBlockedWork(item)?"blocked":item.statusCategory)}>{item.status}</span>{item.statusId && item.statusId !== item.status && <span className="status-badge ml-2">{en.ui["Board: "]}{item.statusId}</span>}{item.labels.map((label) => <span key={label} className="status-badge ml-2">{en.ui["🏷️ "]}{label}</span>)}</p>
          <dl className="ado-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {item.parentKey && <p className="cute-panel-sub">{en.ui["🌳 Parent: "]}{item.parentKey}</p>}
          {item.description && <><h4 className="ado-subhead">{en.ui["Description"]}</h4><p className="whitespace-pre-wrap text-sm leading-7">{item.description}</p></>}
        </div> : <div className="issue-overview-content">
          {history.error ? <p role="alert" className="inline-error">{history.error}</p> : !history.rows ? <ProcessingIndicator>Reading the history from Azure DevOps…</ProcessingIndicator> : history.rows.length ? <ActivityStory rows={history.rows} now={now} /> : <p className="cute-panel-empty">{en.ui["No tracked changes yet."]}</p>}
        </div>}
      </div>
    </div>
  </dialog>;
}
