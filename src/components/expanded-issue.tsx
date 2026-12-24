"use client";
import { en } from "@/lib/i18n/en";
import { useEffect, useState } from "react";
import { displayFieldValue, hasFieldValue } from "@/lib/field-values";
import type { FieldDefinition, StoredIssueFields } from "@/lib/expanded-data";
import type { WorkItem } from "@/lib/types";
type Expanded = StoredIssueFields & { issue: WorkItem; definitions: FieldDefinition[] };
type Tab = "custom" | "all" | "description" | "attachments";
export function ExpandedIssue({ issueKey, embedded = false }: { issueKey: string; embedded?: boolean }) {
  const [open, setOpen] = useState(embedded);
  const [tab, setTab] = useState<Tab>("custom");
  const [value, setValue] = useState<Expanded | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [populated, setPopulated] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    fetch("/api/sync?" + new URLSearchParams({ mode: "issue", key: issueKey }), { signal: abort.signal }).then(async (response) => {
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "Could not load expanded issue fields.");
      if (!abort.signal.aborted) { setValue(body); setError(""); }
    }).catch((cause) => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load fields."); });
    return () => abort.abort();
  }, [open, issueKey, revision]);
  const definitions = new Map((value?.definitions ?? []).map((field) => [field.id, field]));
  const keys = [...new Set([...(value?.definitions.map((field) => field.id) ?? []), ...Object.keys(value?.fields ?? {})])];
  const fields = keys.filter((key) => {
    if (tab === "custom" && !definitions.get(key)?.custom && !key.startsWith("customfield_")) return false;
    if (populated && !hasFieldValue(key === "issuekey" ? value?.issue.key : value?.fields[key])) return false;
    return !filter || [key, definitions.get(key)?.name, displayFieldValue(value?.fields[key])].join(" ").toLowerCase().includes(filter.toLowerCase());
  }).sort((a, b) => (definitions.get(a)?.name ?? a).localeCompare(definitions.get(b)?.name ?? b));
  function fieldValue(key: string) { return key === "issuekey" && !Object.hasOwn(value?.fields ?? {}, key) ? value?.issue.key : value?.fields[key]; }
  const files = Array.isArray(value?.fields.attachment) ? value.fields.attachment as { id?: string; filename?: string; size?: number; mimeType?: string; created?: string; author?: { displayName?: string } }[] : [];
  function exportFields() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = issueKey + "-fields.json"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className={embedded ? "embedded-panel" : "my-5 rounded-lg border border-line p-4"}>
    {!embedded && <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center justify-between text-sm font-semibold">{en.ui["Full synced fields & attachments"]}<span>{open ? "−" : "+"}</span></button>}
    {open && <div className="mt-4">
      {error && <p role="alert" className="text-xs text-danger">{error}<button type="button" onClick={() => setRevision((value) => value + 1)} className="ml-2 underline">{en.ui["Retry"]}</button></p>}
      {!value && !error && <p role="status" className="text-xs text-muted">{en.ui["Loading full synced data…"]}</p>}
      {value && <>
        <div className="flex flex-wrap gap-2">{([["custom", "Custom fields"], ["all", "All fields"], ["description", "Full description"], ["attachments", "Attachments · " + files.length]] as const).map(([key, label]) => <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)} className="ui-button">{label}</button>)}</div>
        <p className="my-3 text-[11px] text-muted">{en.ui["Synced "]}{new Date(value.fetchedAt).toLocaleString()}{en.ui[". Empty fields and fields not returned by Jira are distinguished below."]}</p>
        {["custom", "all"].includes(tab) && <><div className="mb-4 flex flex-wrap items-center gap-3"><input aria-label={en.ui["Find a field"]} placeholder={en.ui["Find a field or value…"]} value={filter} onChange={(event) => setFilter(event.target.value)} className="ui-input min-w-0 flex-1" /><label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={populated} onChange={(event) => setPopulated(event.target.checked)} />{en.ui["Populated only"]}</label><button type="button" onClick={exportFields} className="ui-button">{en.ui["Export fields"]}</button></div>
          <p role="status" className="mb-3 text-xs text-muted">{fields.length}{en.ui[" fields shown"]}</p><dl className="max-h-[65vh] divide-y divide-line overflow-auto">{fields.map((key) => <div key={key} className="py-3"><dt className="text-xs font-semibold">{definitions.get(key)?.name ?? key}<span className="ml-2 font-mono text-[10px] font-normal text-muted">{key}</span></dt><dd className="mt-2 break-words whitespace-pre-wrap text-sm leading-6">{Object.hasOwn(value.fields, key) || key === "issuekey" ? displayFieldValue(fieldValue(key)) : "Not returned by Jira for this issue"}</dd></div>)}</dl>{fields.length === 0 && <p className="py-5 text-sm text-muted">{en.ui["No matching fields. Try clearing the search or including empty fields."]}</p>}</>}
        {tab === "description" && <div><p className="mb-3 text-xs text-muted">{en.ui["The full description is preserved in the synced record, including the original Jira representation in the field export."]}</p><p className="break-words whitespace-pre-wrap text-sm leading-7">{value.issue.description || "No description provided."}</p></div>}
        {tab === "attachments" && <><p className="mb-3 text-xs leading-5 text-muted">{en.ui["Files download from Jira on demand. Access is checked against the live issue before each download."]}</p><ul className="divide-y divide-line">{files.map((file, index) => <li key={file.id ?? index} className="py-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="break-words text-sm font-medium">{file.filename}</p><p className="mt-1 text-[11px] text-muted">{((file.size ?? 0) / 1024).toFixed(1)}{en.ui[" KB · "]}{file.mimeType}{en.ui[" · "]}{file.author?.displayName ?? "Unknown author"}</p><p className="mt-1 text-[11px] text-muted">{file.created}</p></div>{file.id && <a href={"/api/attachment/" + encodeURIComponent(file.id) + "?key=" + encodeURIComponent(issueKey)} download className="ui-button shrink-0">{en.ui["Download ↓"]}</a>}</div></li>)}</ul>{!files.length && <p className="py-5 text-sm text-muted">{en.ui["No attachments were returned for this issue."]}</p>}</>}
      </>}
    </div>}
  </section>;
}
