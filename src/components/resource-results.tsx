import {ProjectDirectory} from "./project-directory";
import { resourceTargetUrl, issueTargetUrl } from "@/lib/external-links";
import { en } from "@/lib/i18n/en";
import { SourceBadge } from "./source-badge";
import type { ExplorerAction, ExplorerRow } from "@/lib/workspace-model";
import type { WorkItem } from "@/lib/types";
import { ageInDays } from "@/lib/insights";
import { EmptyResults } from "./page-ui";
import { Avatar, FlagIcons, typeEmoji } from "./visuals";

type ProjectStats = Record<string, { todo: number; doing: number; done: number; mine: number; overdue: number }>;
const STATE_EMOJI: Record<string, string> = { active: "🏃", future: "🗓️", closed: "🏁" };

export function ResourceResults({ rows, action, onNavigate, projectStats, now, site = "" }: { rows: ExplorerRow[]; action: ExplorerAction; onNavigate: (action: ExplorerAction, target?: string) => void; projectStats?: ProjectStats; now?: Date; site?: string }) {
  const nowMs = now?.getTime() ?? 0;
  if (!rows.length) return null;
  if (action === "projects" || action === "boards") return <ProjectDirectory rows={rows} action={action} site={site} stats={projectStats??{}} onNavigate={onNavigate}/>;
  if (action === "activity") return <ol className="clean-timeline">{rows.map((row) => <li key={row.id}><span className="timeline-marker" aria-hidden="true" /><div className="timeline-entry"><header><strong>{row.title}</strong><time>{row.subtitle}</time></header><dl>{Object.entries(row.cells).map(([label, value]) => <div key={label}><dt>{label.replace(/ \(\d+\)$/, "")}</dt><dd>{value ?? "Not available"}</dd></div>)}</dl></div></li>)}</ol>;
  if (action === "sprints") return <ol className="cute-sprints">{rows.map((row) => {
    const state = String(row.cells.State ?? "").toLowerCase();
    const start = Date.parse(String(row.cells.Start ?? "")), end = Date.parse(String(row.cells.End ?? ""));
    const elapsed = nowMs && Number.isFinite(start) && Number.isFinite(end) && end > start ? Math.min(100, Math.max(0, ((nowMs - start) / (end - start)) * 100)) : null;
    return <li key={row.id} className="sprint-result-item"><button type="button" onClick={() => row.action && onNavigate(row.action, row.target)}>
      <span className="cute-type" aria-hidden="true">{STATE_EMOJI[state] ?? "🏃"}</span>
      <span className="cute-focus-copy"><span className="cute-focus-meta">{state || "sprint"}{Number.isFinite(start) ? " · " + new Date(start).toLocaleDateString() : ""}{Number.isFinite(end) ? " → " + new Date(end).toLocaleDateString() : ""}</span><strong>{row.title}</strong>{row.subtitle && <span className="cute-sprint-goal">{en.ui["🎯 "]}{row.subtitle}</span>}
        {state === "active" && elapsed != null && <span className="cute-sprint-time"><span className="cute-progress tone-bar-lilac"><i style={{ width: elapsed + "%" }} /></span><small>{Math.round(elapsed)}{en.ui["% of the sprint time has passed"]}</small></span>}
      </span>
      <span className="row-arrow" aria-hidden="true">{en.ui["↗"]}</span>
    </button>{resourceTargetUrl(site,action,row) && <a className="external-target-action" href={resourceTargetUrl(site,action,row)!} target="_blank" rel="noopener noreferrer" title={resourceTargetUrl(site,action,row)!}>{en.readOnly.openJira} ↗</a>}</li>;
  })}</ol>;
  if (action === "releases") return <ol className="cute-releases">{rows.map((row) => {
    const released = row.cells.Released === "Yes", archived = row.cells.Archived === "Yes";
    const date = String(row.cells["Release date"] ?? "");
    const late = !released && /^\d{4}-\d{2}-\d{2}$/.test(date) && !!nowMs && date < new Date(nowMs).toISOString().slice(0, 10);
    return <li key={row.id} className={released ? "is-released" : late ? "is-late" : ""}><span aria-hidden="true">{archived ? "🗄️" : released ? "📦" : late ? "⏰" : "🛠️"}</span><span><strong>{row.title}</strong>{row.subtitle && <small>{row.subtitle}</small>}</span><span className="cute-release-date">{released ? "Released" : late ? "Late · was due" : "Planned"} {date && date !== "Not set" ? date : ""}</span>{resourceTargetUrl(site,action,row) && <a href={resourceTargetUrl(site,action,row)!} target="_blank" rel="noopener noreferrer" className="external-target-action" title={resourceTargetUrl(site,action,row)!}>Open release issues ↗</a>}</li>;
  })}</ol>;
  const labels = [...new Set(rows.flatMap((row) => Object.keys(row.cells)))];
  return <div className="data-table-wrap"><table className="clean-table resource-table"><caption className="sr-only">{action}{en.ui[" results"]}</caption><thead><tr><th>{action === "reports" ? "Team member" : action === "worklogs" ? "Author" : action === "epics" ? "Epic" : "Item"}</th>{labels.map((label) => <th key={label}>{label}</th>)}{rows.some((row) => row.action) && <th><span className="sr-only">{en.ui["Explore"]}</span></th>}</tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><div className="resource-title">{row.action ? <button type="button" className="table-resource-link" onClick={() => onNavigate(row.action!, row.target)}>{row.title}</button> : <strong>{row.title}</strong>}{row.subtitle && <small>{row.subtitle}</small>}{resourceTargetUrl(site,action,row) && <a href={resourceTargetUrl(site,action,row)!} target="_blank" rel="noopener noreferrer" className="external-target-action" title={resourceTargetUrl(site,action,row)!}>{en.readOnly.openJira} ↗</a>}</div></td>{labels.map((label) => <td key={label}>{["Status", "State"].includes(label) && row.cells[label] ? <span className="status-badge">{row.cells[label]}</span> : row.cells[label] ?? "—"}</td>)}{rows.some((item) => item.action) && <td>{row.action && <button type="button" aria-label={"Open " + row.title} className="row-open-button" onClick={() => onNavigate(row.action!, row.target)}>{en.ui["↗"]}</button>}</td>}</tr>)}</tbody></table></div>;
}

export function KanbanResults({ columns, issues, onOpen, now, site = "" }: { columns: { name: string; statusIds: string[] }[]; issues: WorkItem[]; onOpen: (issue: WorkItem) => void; now: Date; site?: string }) {
  const max = Math.max(1,...columns.map(column => issues.filter(issue => column.statusIds.includes(issue.statusId ?? issue.status)).length));
  return <div className="clean-kanban">{columns.map(column => {
    const items = issues.filter(issue => column.statusIds.includes(issue.statusId ?? issue.status));
    const points = items.reduce((sum,issue) => sum + (issue.storyPoints ?? 0),0);
    return <section key={column.name}><header><h3>{column.name}</h3><span>{items.length}{points ? ` · ${points} pts` : ""}</span></header><span className="kanban-load" aria-hidden="true"><i style={{width:items.length/max*100+"%"}}/></span><div>{items.map(issue => { const quiet = issue.statusCategory !== "done" ? ageInDays(issue.updated,now) : 0; const href = issueTargetUrl(issue,site); return <article key={issue.id} className={"kanban-card prio-" + issue.priority.toLowerCase()}><div className="kanban-card-meta"><small><span aria-hidden="true">{typeEmoji(issue.type)}</span> {href ? <a href={href} target="_blank" rel="noopener noreferrer" title={href}>{issue.key} ↗</a> : issue.key}</small><SourceBadge item={issue}/></div><button type="button" className="kanban-title-button" onClick={() => onOpen(issue)}>{issue.summary}</button><FlagIcons issue={issue} now={now}/><footer><span className="kanban-owner"><Avatar name={issue.assignee} size={22}/>{issue.assignee ?? "Unassigned"}</span><span>{quiet >= 7 ? `${quiet}d quiet` : ""}{issue.storyPoints != null ? ` · ${issue.storyPoints} pts` : ""}</span></footer></article>; })}{!items.length && <p className="kanban-empty">No issues in this column</p>}</div></section>;
  })}{!columns.length && <EmptyResults title="No board columns"/>}</div>;
}
