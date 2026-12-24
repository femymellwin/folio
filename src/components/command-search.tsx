"use client";
import {useRightPanel} from "./use-right-panel";
import { en } from "@/lib/i18n/en";
import { SourceBadge } from "./source-badge";
import { useEffect, useRef, useState } from "react";
import { sourceIdentity, type SourceFilter } from "@/lib/sources";
import { visibleNavigation, type AppView } from "@/lib/navigation";
import type { DashboardData, WorkItem } from "@/lib/types";
export function CommandSearch({ data, onNavigate, onIssue, source="all" }: { data: DashboardData; source?:SourceFilter; onNavigate: (view: AppView) => void; onIssue: (issue: WorkItem) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const pages = visibleNavigation({ jira: data.sources?.jira ?? true, ado: data.sources?.ado ?? false, github:!!data.sources?.github, account: data.mode === "live" },source).filter((item) => !query || item.label.toLowerCase().includes(query.toLowerCase()));
  const issues = query.trim() ? [...new Map([...data.issues, ...data.shipped, ...data.library, ...data.waiting, ...data.watching].map((item) => [sourceIdentity(item), item])).values()].filter((item) => [item.key, item.summary].join(" ").toLowerCase().includes(query.toLowerCase())).slice(0, 7) : [];
  const [isOpen,setOpen]=useState(false);
  useRightPanel(dialog,input,isOpen);
  function open(){setQuery("");setOpen(true);}
  function close(){setOpen(false);}
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        if (document.querySelector('dialog[open]') && !dialog.current?.open) return;
        if (document.querySelector('.app-main[inert]')) return;
        event.preventDefault();
        setQuery("");setOpen(value=>!value);
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  return <>
    <button type="button" onClick={open} className="command-trigger" aria-haspopup="dialog" aria-expanded={isOpen}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5" /></svg><span>{en.ui["Find a page or issue"]}</span><kbd>{en.ui["⌘ K"]}</kbd></button>
    <dialog ref={dialog} className="command-dialog" aria-labelledby="command-title" onCancel={close} onClick={(event) => { if (event.target === dialog.current) close(); }}>
      <div className="command-box"><div className="command-input-row"><span id="command-title" className="sr-only">{en.ui["Search workspace"]}</span><input ref={input} aria-label={en.ui["Find a page or loaded issue"]} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={en.ui["Where would you like to go?"]} onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          if (issues.length) { close(); onIssue(issues[0]); } else if (pages.length) { close(); onNavigate(pages[0].id); }
        }
      }} /><button type="button" onClick={close} className="ui-button">{en.ui["Esc"]}</button></div>
      <div className="command-results">{issues.length > 0 && <><p>{en.ui["Loaded issues"]}</p>{issues.map((issue) => <button type="button" key={sourceIdentity(issue)} onClick={() => { close(); onIssue(issue); }}><span className="font-mono text-xs text-pine">{issue.key}</span><SourceBadge item={issue} /><span className="truncate">{issue.summary}</span><span className="ml-auto text-muted">{en.ui["↗"]}</span></button>)}</>}
        {pages.length > 0 && <><p>{en.ui["Go to"]}</p>{pages.map((item) => <button type="button" key={item.id} onClick={() => { close(); onNavigate(item.id); }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d={item.path} /></svg>{item.label}<span className="ml-auto text-muted">{en.ui["↗"]}</span></button>)}</>}
        {!pages.length && !issues.length && <div className="p-8 text-center text-sm text-muted">{en.ui["No matches in your pages or loaded issues."]}</div>}
      </div><footer>{data.sources?.jira?en.ui["Searches loaded issues. Use Advanced search to query all permitted Jira work."]:"Searches the pages and tickets loaded for your selected sources."}</footer></div>
    </dialog>
  </>;
}
