"use client";
import {useRightPanel} from "./use-right-panel";
import { useRef } from "react";
import type { DashboardData,WorkItem } from "@/lib/types";
import { issueTargetUrl } from "@/lib/external-links";
import { SourceBadge } from "./source-badge";
import { TargetLink } from "./target-link";
import { useSavedIssues } from "./use-saved-issues";
export function GitHubIssueDrawer({item,data,onClose}:{item:WorkItem;data:DashboardData;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null),close=useRef<HTMLButtonElement>(null),saved=useSavedIssues(JSON.stringify([data.mode,data.site,data.email]));
  useRightPanel(dialog,close);
  const href=issueTargetUrl(item),fields=Object.entries(item.github?.fields??{});
  return <dialog ref={dialog} className="issue-drawer" aria-labelledby="github-issue-title" onCancel={onClose} onClick={event=>{if(event.target===dialog.current)onClose();}}><div className="drawer-surface"><header className="drawer-header"><div><SourceBadge item={item}/><p>{item.key}</p><h2 id="github-issue-title">{item.summary}</h2></div><button ref={close} className="icon-button" type="button" aria-label="Close issue details" onClick={onClose}>×</button></header><TargetLink href={href} source="github"/><div className="github-issue-content"><div className="github-issue-actions"><span className={"status-badge status-"+item.statusCategory}>{item.status}</span><button type="button" className="ui-button" onClick={()=>saved.toggle(item.key)}>{saved.keys.includes(item.key)?"Remove bookmark":"Save on this browser"}</button></div><dl className="github-issue-facts"><div><dt>Assignees</dt><dd>{item.assignee??"Unassigned"}</dd></div><div><dt>Repository</dt><dd>{item.github?.repo||"Project draft"}</dd></div><div><dt>Priority</dt><dd>{item.priority}</dd></div><div><dt>Updated</dt><dd>{item.updated&&Number.isFinite(Date.parse(item.updated))?new Date(item.updated).toLocaleString():"Not returned"}</dd></div></dl><h3>Description</h3><div className="github-description">{item.description||"No description was provided."}</div>{fields.length>0&&<><h3>Project fields</h3><dl className="github-issue-facts">{fields.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value||"Not set"}</dd></div>)}</dl></>}</div></div></dialog>;
}
