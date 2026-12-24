"use client";
import { en } from "@/lib/i18n/en";
import { useEffect, useState } from "react";
import { displayFieldValue } from "@/lib/field-values";
type Capture = { available: boolean; data: unknown; error: string; status: number; at: string };
type Entry = Capture & { kind: string; key: string };
type Configuration = { at: string | null; catalogs: { projects: Capture | null; boards: Capture | null } | null; records: Entry[] };
export function ConfigurationPanel({ stamp, target, embedded = false }: { embedded?: boolean; stamp?: string | null; target?: { type: "project" | "board"; key: string } }) {
  const [open, setOpen] = useState(embedded);
  const [data, setData] = useState<Configuration | null>(null);
  const [error, setError] = useState("");
  const [group, setGroup] = useState("project");
  const [search, setSearch] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    fetch("/api/sync?mode=configuration", { signal: abort.signal }).then(async (response) => {
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "Could not read configuration.");
      if (!abort.signal.aborted) { setData(body); setError(""); }
    }).catch((cause) => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not read configuration."); });
    return () => abort.abort();
  }, [open, stamp, revision]);
  const entries = (data?.records ?? []).filter((row) => row.kind.startsWith((target?.type ?? group) + "-") && (!target || row.key === target.key) && (!search || [row.key, row.kind, JSON.stringify(row.data)].join(" ").toLowerCase().includes(search.toLowerCase())));
  return <section className={embedded ? "embedded-panel" : "query-panel my-5"}>
    {!embedded && <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex w-full items-center justify-between text-sm font-semibold">{en.ui["Project, release & board configuration"]}<span>{open ? "−" : "+"}</span></button>}
    {open && <div className="mt-4">
      {error && <p role="alert" className="text-xs text-danger">{error}<button type="button" onClick={() => setRevision((value) => value + 1)} className="ml-2 underline">{en.ui["Retry"]}</button></p>}
      {!data && !error && <p role="status" className="text-xs text-muted">{en.ui["Loading configuration…"]}</p>}
      {data && <>
        <p className="mb-4 text-xs leading-5 text-muted">{en.ui["Configuration from "]}{data.at ? new Date(data.at).toLocaleString() : "no completed expanded sync yet"}{en.ui[". This includes project leads and issue types, release dates and states, components, board columns, estimation, ranking, filters, and sprint settings where available."]}</p>
        {data.catalogs && Object.entries(data.catalogs).filter(([, value]) => value && !value.available).map(([name, value]) => <p key={name} role="status" className="mb-3 text-xs text-danger">{name}{en.ui[": "]}{value?.error}{en.ui[" (HTTP "]}{value?.status}{en.ui[")"]}</p>)}
        <div className="mb-4 flex flex-wrap gap-3">{!target && <select aria-label={en.ui["Configuration group"]} className="ui-input" value={group} onChange={(event) => setGroup(event.target.value)}><option value="project">{en.ui["Projects & releases"]}</option><option value="board">{en.ui["Boards & filters"]}</option></select>}<input aria-label={en.ui["Search configurations"]} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={en.ui["Find configuration…"]} className="ui-input min-w-0 flex-1" /></div>
        <div className="max-h-[70vh] space-y-3 overflow-auto">{entries.map((entry) => {
          const title = entry.kind.replace(/-/g, " ");
          const rows = Array.isArray(entry.data) ? entry.data : [entry.data];
          return <details key={entry.kind + entry.key} className="rounded-lg border border-line bg-white p-4"><summary className="cursor-pointer text-xs font-semibold capitalize">{entry.key}{en.ui[" · "]}{title} <span className="ml-2 font-normal">{entry.available ? Array.isArray(entry.data) ? rows.length + " records" : "Available" : "Unavailable"}</span></summary>
            {!entry.available ? <p className="mt-3 text-xs text-danger">{entry.error}{en.ui[" · HTTP "]}{entry.status}</p> : <div className="mt-4 space-y-4">{rows.map((value, index) => { const row: Record<string, unknown> = value && typeof value === "object" ? value as Record<string, unknown> : { value }; return <article key={index} className="rounded-lg bg-paper p-3"><h4 className="text-sm font-semibold">{String(row.name ?? row.key ?? (Array.isArray(entry.data) ? "Record " + (index + 1) : entry.key))}</h4><dl className="mt-3 space-y-3">{Object.entries(row).filter(([name]) => !["self", "avatarUrls", "expand"].includes(name)).map(([name, value]) => <div key={name}><dt className="text-[10px] font-medium text-muted">{name}</dt><dd className="mt-1 break-words whitespace-pre-wrap text-xs leading-5">{displayFieldValue(value)}</dd></div>)}</dl></article>; })}{!rows.length && <p className="text-xs text-muted">{en.ui["Jira returned no records."]}</p>}</div>}
          </details>;
        })}</div>
        {!entries.length && <p className="py-5 text-sm text-muted">{en.ui["No matching configuration. Run a full sync to collect the expanded data."]}</p>}
      </>}
    </div>}
  </section>;
}
