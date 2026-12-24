"use client";
import { en } from "@/lib/i18n/en";
import { useEffect, useState } from "react";
import { plainText } from "@/lib/issue-text";
type Resource = "history" | "worklogs" | "comments";
type Data = { entries: Record<string, unknown>[]; next: boolean; total: number; coverage: { complete: boolean; error: string } | null; at: string | null };
export function SyncedIssueData({ issueKey, embedded = false }: { issueKey: string; embedded?: boolean }) {
  const [tab, setTab] = useState<Resource | null>(embedded ? "history" : null);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!tab) return;
    const abort = new AbortController();
    fetch("/api/sync?" + new URLSearchParams({ resource: tab, key: issueKey, page: String(page) }), { signal: abort.signal }).then(async (response) => {
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "Could not read synced details.");
      if (!abort.signal.aborted) { setData(body); setError(""); }
    }).catch((cause) => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load details."); });
    return () => abort.abort();
  }, [tab, page, issueKey]);
  return <section className={embedded ? "embedded-panel" : "my-5 rounded-lg border border-line p-4"}><h3 className="text-sm font-semibold">{en.ui["Deep synced details"]}</h3><p className="mt-2 text-xs text-muted">{en.ui["Browse all collected entries beyond the live preview. Run a full sync first."]}</p><div className="my-3 flex flex-wrap gap-2">{(["history", "worklogs", "comments"] as const).map((value) => <button type="button" key={value} onClick={() => { setTab(value); setPage(0); setData(null); setError(""); }} aria-pressed={tab === value} className="ui-button capitalize">{value}</button>)}</div>{error && <p role="alert" className="text-xs text-danger">{error}</p>}{tab && !data && !error && <p role="status" className="text-xs text-muted">{en.ui["Loading synced entries…"]}</p>}{data && <><p className="mb-3 text-xs text-muted">{data.total}{en.ui[" entries · "]}{data.coverage?.complete ? "Complete as of last sync" : data.coverage?.error || "No completed coverage yet"}{data.at ? " · " + new Date(data.at).toLocaleString() : ""}</p><ol className="max-h-96 space-y-3 overflow-auto">{data.entries.map((entry, index) => {
    const author = entry.author as { displayName?: string } | undefined;
    const changes = Array.isArray(entry.items) ? entry.items as { field?: string; fromString?: string; toString?: string }[] : [];
    return <li key={String(entry.id ?? index)} className="rounded-md bg-paper p-3 text-xs"><p className="font-medium">{author?.displayName ?? "Unknown author"}<span className="ml-2 font-normal text-muted">{String(entry.created ?? entry.started ?? "")}</span></p>{changes.map((change, at) => <p key={at} className="mt-2">{change.field}{en.ui[": "]}{change.fromString ?? "Empty"}{en.ui[" → "]}{change.toString ?? "Empty"}</p>)}{tab === "worklogs" && <p className="mt-2">{(Number(entry.timeSpentSeconds ?? 0) / 3600).toFixed(2)}{en.ui[" hours"]}</p>}<p className="mt-2 whitespace-pre-wrap leading-5">{plainText(entry.body ?? entry.comment)}</p></li>;
  })}</ol><div className="mt-3 flex gap-2"><button type="button" className="ui-button disabled:opacity-40" disabled={page === 0} onClick={() => { setPage((value) => value - 1); setData(null); }}>{en.ui["Previous"]}</button><button type="button" className="ui-button disabled:opacity-40" disabled={!data.next} onClick={() => { setPage((value) => value + 1); setData(null); }}>{en.ui["Next entries"]}</button></div></>}</section>;
}
