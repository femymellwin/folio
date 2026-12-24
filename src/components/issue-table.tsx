"use client";
import { useMemo, useState } from "react";
import { issueTargetUrl } from "@/lib/external-links";
import { en } from "@/lib/i18n/en";
import { sourceIdentity } from "@/lib/sources";
import { dueBucket, isBlockedWork } from "@/lib/work-presentation";
import type { WorkItem } from "@/lib/types";
import { formatAgo, scoreItem, sortIssues, type IssueSort } from "@/lib/insights";
import { SourceBadge } from "./source-badge";
import { Avatar, FlagIcons } from "./visuals";
export function IssueTable({ issues, onOpen, now, time = false, savedKeys = [], caption = "Issues", signals = false, compact = false, hideFlags = false, site = "" }: { issues: WorkItem[]; onOpen: (issue: WorkItem) => void; now: Date; time?: boolean; savedKeys?: string[]; caption?: string; signals?: boolean; compact?: boolean; hideFlags?: boolean; site?: string }) {
  const copy = en.dataView;
  const showSignals = signals && !compact;
  const [sort, setSort] = useState<IssueSort | null>(null);
  const [descending, setDescending] = useState(false);
  const rows = useMemo(() => { const sorted = sort ? sortIssues(issues, sort, now) : issues; return descending ? [...sorted].reverse() : sorted; }, [issues, sort, now, descending]);
  function order(next: IssueSort) { if (sort === next) setDescending(value => !value); else { setSort(next); setDescending(false); } }
  return <div className="data-table-wrap"><table className={"clean-table issue-data-table" + (showSignals ? " with-signals" : "") + (compact ? " is-compact" : "")}><caption className="sr-only">{caption}</caption><thead><tr>
    <th aria-sort={sort === "title" ? descending ? "descending" : "ascending" : "none"}><button type="button" onClick={() => order("title")}>{en.ui["Issue "]}<span aria-hidden="true">{sort === "title" ? descending ? "↓" : "↑" : "↕"}</span></button></th>
    <th>{en.ui["Status"]}</th>{showSignals && <th>{copy.reason}</th>}{!compact && <th className="table-secondary">{copy.assignee}</th>}<th className={compact ? undefined : "table-secondary"}>{copy.priority}</th>
    {!compact && (time ? <><th>{en.ui["Estimated"]}</th><th>{en.ui["Logged"]}</th><th>{en.ui["Remaining"]}</th></> : <th aria-sort={sort === "due" ? descending ? "descending" : "ascending" : "none"}><button type="button" onClick={() => order("due")}>{en.ui["Due date "]}<span aria-hidden="true">{sort === "due" ? descending ? "↓" : "↑" : "↕"}</span></button></th>)}
    <th aria-sort={sort === "updated" ? descending ? "ascending" : "descending" : "none"}><button type="button" onClick={() => order("updated")}>{copy.updated}<span aria-hidden="true">{sort === "updated" ? descending ? "↑" : "↓" : "↕"}</span></button></th><th className="table-open"><span className="sr-only">{en.ui["Open issue"]}</span></th>
  </tr></thead><tbody>{rows.map(issue => {
    const target = issueTargetUrl(issue,site);
    const bucket = dueBucket(issue, now);
    const validDue = issue.due && /^\d{4}-\d{2}-\d{2}$/.test(issue.due) && Number.isFinite(Date.parse(issue.due));
    const days = validDue && issue.due ? Math.round((Date.parse(issue.due.slice(0,10) + "T00:00:00Z") - Date.parse(now.toISOString().slice(0,10) + "T00:00:00Z")) / 86400000) : null;
    const reasons = showSignals ? scoreItem(issue, now).reasons.slice(0,2) : [];
    const updated = Number.isFinite(Date.parse(issue.updated));
    return <tr key={sourceIdentity(issue)}>
      <td className="issue-title-cell"><div className="issue-cell-meta"><span className="table-issue-key">{savedKeys.includes(issue.key) && <span aria-label={en.ui["Saved"]}>★ </span>}{target ? <a className="ticket-key-link" href={target} target="_blank" rel="noopener noreferrer" title={target}>{issue.key} ↗</a> : issue.key}<SourceBadge item={issue}/>{!hideFlags && !compact && !showSignals && <FlagIcons issue={issue} now={now}/>}</span></div><button type="button" className="issue-summary-button" onClick={() => onOpen(issue)}><strong>{issue.summary}</strong></button><span className="issue-project-line">{issue.projectName}{!compact && " · " + issue.type}{issue.ado?.org ? " · " + issue.ado.org : ""}</span></td>
      <td><span className={"status-badge status-" + (isBlockedWork(issue)?"blocked":issue.statusCategory)}>{issue.status}</span></td>
      {showSignals && <td className="signals-cell">{reasons.length ? <ul>{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul> : <span className="table-muted">{issue.statusCategory === "done" ? "Resolved" : copy.noReason}</span>}</td>}
      {!compact && <td className="table-secondary"><span className="person-label"><Avatar name={issue.assignee} size={25}/>{issue.assignee ?? "Unassigned"}</span></td>}
      <td className={compact ? undefined : "table-secondary"}><span className={"priority-label " + (/highest|critical|blocker|high|major/i.test(issue.priority) ? "priority-high" : "")}><i aria-hidden="true"/>{issue.priority}</span></td>
      {!compact && (time ? [issue.estimateSeconds, issue.spentSeconds, issue.remainingSeconds].map((value,index) => <td key={index} className="numeric-cell">{value == null ? "—" : (value / 3600).toFixed(1) + " h"}</td>) : <td className={bucket === "overdue" ? "due-overdue due-data-cell" : "due-data-cell"}>{days != null && issue.due ? <><time dateTime={issue.due}>{new Intl.DateTimeFormat("en",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(issue.due.slice(0,10) + "T12:00:00Z"))}</time><small>{issue.statusCategory === "done" ? "" : days < 0 ? `${-days}d overdue` : days === 0 ? copy.today : `In ${days}d`}</small></> : <span className="table-muted">{copy.dateMissing}</span>}</td>)}
      <td className="updated-data-cell">{updated ? <time dateTime={issue.updated} title={new Date(issue.updated).toISOString()}>{formatAgo(issue.updated,now)}</time> : <span className="table-muted">Unknown</span>}</td>
      <td>{target ? <a className="row-open-button" href={target} target="_blank" rel="noopener noreferrer" title={target} aria-label={(issue.source === "github" ? "Open in GitHub" : issue.source === "ado" ? en.readOnly.openAdo : en.readOnly.openJira) + ": " + issue.key}>↗</a> : <button type="button" className="row-open-button" aria-label={en.readOnly.details + ": " + issue.key} onClick={() => onOpen(issue)}>→</button>}</td>
    </tr>;
  })}</tbody></table></div>;
}
