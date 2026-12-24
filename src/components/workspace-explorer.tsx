"use client";
import {ProjectDirectory} from "./project-directory";
import {DailyScrumWorkspace} from "./scrum-review";
import {Standup} from "./standup";
import type {DashboardContext} from "@/lib/workspace-profile";
import {ProcessingIndicator} from "./processing-indicator";

import { jiraTargetUrl } from "@/lib/external-links";
import { TargetLink } from "./target-link";
import { en } from "@/lib/i18n/en";
import { useEffect, useRef, useState, useSyncExternalStore,type ReactNode } from "react";
import type { DashboardData, WorkItem } from "@/lib/types";
import { type ExplorerAction, type ExplorerResult, type ExplorerQuery, type WorkspaceView } from "@/lib/workspace-model";
import { ConfigurationPanel } from "./configuration-panel";
import { PageHeading, PageNotes, MetricStrip, EmptyResults } from "./page-ui";
import { IssueTable } from "./issue-table";
import { ResourceResults, KanbanResults } from "./resource-results";
import { IssueDrawer } from "./issue-drawer";
import { ReportSummary } from "./report-summary";
import { IssueInsights } from "./visuals";
import { HierarchyTree } from "./hierarchy-tree";
import { ActivityStory, RecentIssuePicker } from "./activity-story";
import { TimeBudget } from "./time-budget";

const TITLES: Record<WorkspaceView, string> = { projects: "Projects", boards: "Boards & sprints", epics: "Epics & hierarchy", activity: "Issue activity", time: "Time tracking", reports: "Team reports", search: "Advanced search" };
const DESCRIPTIONS: Record<WorkspaceView, string> = {
  projects: "Find a project, see your loaded open work, and go straight to its tickets.",
  boards: "Your boards, sprints and team conversations in one place.",
  epics: "The real tree: initiatives → epics → stories → sub-tasks, with progress rolled up at every level.",
  activity: "The life story of an issue: where it went, who touched it, and where it got stuck.",
  time: "Estimates versus reality. Spot over-budget work and how good the team's estimates are.",
  reports: "Workload, overdue work, daily trends, and history-based cycle time for your query.",
  search: "Search across your permitted Jira work with JQL, then see the results as pictures, not just rows.",
};
const GUIDES: Record<WorkspaceView, [string, string[]]> = {
  projects: ["🗂️", ["Each project shows how much of your loaded work sits in it, with a mini status bar (blue to do, purple in progress, green done).", "Open a project for a donut of its status, who is working on what, how old the open work is, and anomalies Jira doesn't flag."]],
  boards: ["🧷", ["Open a board to see its columns. Cards show type, owner, and warning icons (🔥 overdue, 🚧 blocked, 🐢 stalled).", "The insight panels above the board summarise the sprint's health: progress, story points, and who is overloaded."]],
  epics: ["🌳", ["Click ▸ to open a branch. Bars show how many of the lowest-level items below are done.", "Health icons: 🎁 ready to close, 🪺 closed but children still open, 🫙 empty epic, 📏 child due after parent, 🐌 parent stuck in To Do.", "Use “Problems only” to see just the branches that need a tidy-up."]],
  activity: ["📜", ["Pick an issue to see its status journey as a path. 🏓 marks the times it went backwards.", "The detective panel calls out ping-pong, frequent reassignment, moved due dates and long waits."]],
  time: ["⏱️", ["Each bar is one issue: the filled part is logged time, the light part is what's remaining, and the tick mark is the original estimate.", "Estimate accuracy compares logged time to the estimate for finished work only. 100% means spot on."]],
  reports: ["📊", ["Bars compare people's open versus completed work; 🏋️ flags someone carrying far more than the rest.", "The flow chart shows whether new work arrives faster than it gets finished."]],
  search: ["🔎", ["Run any JQL. Results come with a status donut, workload, age, and anomaly cards before the table.", "Save queries you use often. They stay in this browser."]],
};
const INSIGHT_ACTIONS: ExplorerAction[] = ["project", "board", "backlog", "sprint", "children", "search"];
const control = "rounded-md border border-line bg-white px-3 py-2.5 text-sm";
type SavedQuery = { name: string; jql: string };
function subscribe(notify: () => void) {
  window.addEventListener("storage", notify); window.addEventListener("folio-queries", notify);
  return () => { window.removeEventListener("storage", notify); window.removeEventListener("folio-queries", notify); };
}
function readQueries(raw: string): SavedQuery[] {
  try {
    const entries: unknown = JSON.parse(raw);
    return Array.isArray(entries) ? entries.filter((entry): entry is SavedQuery => !!entry && typeof entry === "object" && typeof entry.name === "string" && typeof entry.jql === "string") : [];
  } catch { return []; }
}

export function WorkspaceExplorer({ view, data, initialTarget = "", onPinContext,headingActions }: { headingActions?:ReactNode;view: WorkspaceView; data: DashboardData; initialTarget?: string;onPinContext?:(context:DashboardContext)=>void }) {
  const initial: ExplorerQuery = { action: initialTarget && view === "projects" ? "project" : view, target: initialTarget, cursor: "", jql: "" };
  const [query, setQuery] = useState(initial);
  const [result, setResult] = useState<ExplorerResult | null>(null);
  const [jql, setJql] = useState(view === "reports" ? "updated >= -90d ORDER BY updated DESC" : view === "time" ? "timespent > 0 ORDER BY updated DESC" : "ORDER BY updated DESC");
  const [issueKey, setIssueKey] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState<WorkItem | null>(null);
  const [trail, setTrail] = useState<ExplorerQuery[]>([]);
  const [revision, setRevision] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState("");
  const [compact, setCompact] = useState(false);
  const [aux, setAux] = useState<"content" | "configuration">("content");
  const [boardLayout, setBoardLayout] = useState<"board" | "list" | "scrum">("board");
  const storeKey = "folio:queries:" + JSON.stringify([data.mode, data.site, data.email]);
  const savedRaw = useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(storeKey) ?? "[]"; } catch { return "[]"; } }, () => "[]");
  const saved = readQueries(savedRaw);
  const needsKey = view === "activity" && !query.target;
  const now = new Date(data.fetchedAt);
  const loaded = [...new Map([...data.issues, ...data.waiting, ...data.watching, ...data.shipped, ...data.library].map((issue) => [issue.key, issue])).values()];
  const recentKeys = [...loaded].sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
  const projectStats = loaded.reduce<Record<string, { todo: number; doing: number; done: number; mine: number; overdue: number }>>((map, issue) => {
    const row = map[issue.projectKey] ??= { todo: 0, doing: 0, done: 0, mine: 0, overdue: 0 };
    if (issue.statusCategory === "done") row.done++; else if (issue.statusCategory === "indeterminate") row.doing++; else row.todo++;
    if (data.issues.some((mine) => mine.key === issue.key)) row.mine++;
    if (issue.statusCategory !== "done" && issue.due && issue.due < data.fetchedAt.slice(0, 10)) row.overdue++;
    return map;
  }, {});

  useEffect(() => {
    if (needsKey) return;
    const abort = new AbortController(); controller.current = abort;
    let active = true;
    // The promise keeps request state tied to this effect and its cancellation.
    Promise.resolve().then(async () => {
      if (!active) return;
      setPending(true); setError("");
      try {
        const params = new URLSearchParams(query);
        const response = await fetch("/api/workspace?" + params, { signal: abort.signal });
        const body = await response.json() as ExplorerResult & { error?: string };
        if (!response.ok) throw new Error(body.error ?? "Could not load this view.");
        if (active) setResult(body);
      } catch (cause) {
        if (active && !abort.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load Jira.");
      } finally { if (active) setPending(false); }
    });
    return () => { active = false; abort.abort(); };
  }, [query, needsKey, revision, data.fetchedAt]);

  function navigate(action: ExplorerAction, target = "", nextJql = "") {
    controller.current?.abort();
    setTrail((current) => [...current, query]); setResult(null); setSelected(null); setMessage("");
    setFilter(""); setStatus(""); setAux("content");
    setQuery({ action, target, cursor: "", jql: nextJql });
  }
  function back() {
    const previous = trail.at(-1); if (!previous) return;
    controller.current?.abort(); setTrail((current) => current.slice(0, -1)); setResult(null); setSelected(null); setFilter(""); setStatus(""); setQuery(previous);
  }
  function saveQuery() {
    if (!name.trim() || !jql.trim()) { setMessage("Enter a name and JQL to save this view."); return; }
    try {
      const current = readQueries(localStorage.getItem(storeKey) ?? "[]");
      localStorage.setItem(storeKey, JSON.stringify([...current.filter((entry) => entry.name !== name.trim()), { name: name.trim(), jql: jql.trim() }]));
      window.dispatchEvent(new Event("folio-queries")); setMessage("View saved on this browser."); setName("");
    } catch { setMessage("Browser storage is unavailable. The query could not be saved."); }
  }
  function deleteQuery(title: string) {
    try {
      localStorage.setItem(storeKey, JSON.stringify(readQueries(localStorage.getItem(storeKey) ?? "[]").filter((entry) => entry.name !== title)));
      window.dispatchEvent(new Event("folio-queries")); setMessage("Saved view removed.");
    } catch { setMessage("Could not remove this saved view."); }
  }
  const needle = filter.trim().toLowerCase();
  const scrumResource=["board","sprint","backlog"].includes(query.action),scrumMode=scrumResource&&boardLayout==="scrum";
  const issues = (result?.issues ?? []).filter((issue) => (!status || issue.status === status) && (!needle || [issue.key, issue.summary, issue.assignee, issue.projectName].join(" ").toLowerCase().includes(needle)));
  const rows = (result?.rows ?? []).filter((row) => (!status || query.action !== "epics" || row.cells.Status === status) && (!needle || [row.title, row.subtitle, ...Object.values(row.cells)].join(" ").toLowerCase().includes(needle)));
  const onIssue = (issue: WorkItem) => { setSelected(issue); setMessage(""); };
  const columns = result?.columns?.length ? result.columns : [...new Set(issues.map((issue) => issue.status))].map((status) => ({ name: status, statusIds: issues.filter((issue) => issue.status === status).map((issue) => issue.statusId ?? issue.status) }));
  const otherIssues = result?.columns?.length ? issues.filter((issue) => !result.columns!.some((column) => column.statusIds.includes(issue.statusId ?? ""))) : [];
  const boardColumns = otherIssues.length ? [...columns, { name: "Unmapped", statusIds: otherIssues.map((issue) => issue.statusId ?? issue.status) }] : columns;


  const directory=query.action==="projects"||query.action==="boards";
  const projectContext = ["project", "releases"].includes(query.action) ? query.target : [...trail].reverse().find((item) => item.action === "project")?.target;
  const boardContext = ["board", "backlog", "sprints"].includes(query.action) ? query.target : undefined;
  const title = query.action === "project" ? result?.issues[0]?.projectName || query.target : query.action === "board" ? "Board " + query.target : query.action === "children" ? "Epic " + query.target : query.action === "sprint" ? result?.title || "Sprint " + query.target : ["activity", "worklogs"].includes(query.action) && query.target ? (query.action === "activity" ? "Activity" : "Worklogs") + " · " + query.target : TITLES[view];
  function resetRoot() { controller.current?.abort(); setTrail([]); setResult(null); setFilter(""); setStatus(""); setAux("content"); setQuery({ action: view, target: "", cursor: "", jql: "" }); }
  const targetKind = ["children","activity","worklogs"].includes(query.action) && query.target ? "issue" : query.action === "project" ? "project" : query.action === "releases" ? "releases" : ["board","sprints"].includes(query.action) ? "board" : query.action === "backlog" ? "backlog" : query.action === "sprint" ? "sprint" : query.jql ? "query" : "home";
  const destination = data.mode === "live" ? jiraTargetUrl(data.site, targetKind, targetKind === "query" ? query.jql : query.target) : null;
  const queryForm = <form onSubmit={(event) => { event.preventDefault(); navigate(view, "", jql); }} className="query-editor">
    <label htmlFor="workspace-jql">{en.ui["JQL query"]}</label><div className="query-input-row"><input id="workspace-jql" value={jql} onChange={(event) => setJql(event.target.value)} maxLength={4000} className={control + " font-mono"} /><button type="submit" disabled={pending} className="primary-button">{en.ui["Run query"]}</button></div>
    <div className="query-shortcuts">{[["My open issues", "assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC"], ["Recently updated", "updated >= -7d ORDER BY updated DESC"], ["High priority", "priority in (Highest, High) AND resolution = Unresolved ORDER BY updated DESC"]].map(([label, value]) => <button type="button" key={label} onClick={() => { setJql(value); navigate(view, "", value); }}>{label}</button>)}</div>
    {view === "search" && <details className="save-view-control"><summary>{en.ui["Save or open a view"]}</summary><div><label className="sr-only" htmlFor="saved-view-name">{en.ui["Saved view name"]}</label><input id="saved-view-name" placeholder={en.ui["View name"]} value={name} onChange={(event) => setName(event.target.value)} maxLength={100} className="ui-input" /><button type="button" onClick={saveQuery} className="ui-button">{en.ui["Save current query"]}</button></div>{saved.map((entry) => <div key={entry.name}><button type="button" onClick={() => { setJql(entry.jql); navigate("search", "", entry.jql); }} className="text-action">{entry.name}</button><button type="button" aria-label={"Delete saved view " + entry.name} onClick={() => deleteQuery(entry.name)} className="text-action">{en.ui["Remove"]}</button></div>)}</details>}
  </form>;
  return <section className={"clean-page explorer " + (compact ? "is-compact" : "")+(directory?" directory-page":"")}>
    <PageHeading title={title} description={DESCRIPTIONS[view]} context={directory?undefined:trail.length > 0 || query.target ? <><button type="button" onClick={resetRoot}>{TITLES[view]}</button><span>{en.ui["/"]}</span><span>{query.target || query.action}</span></> : undefined} details={<><PageNotes points={GUIDES[view][1]}/><TargetLink href={destination} source="jira"/>{directory&&<p>Counts use tickets already loaded in Folio, not full project totals. Open a project or board to read its work.</p>}</>} actions={<>{headingActions}{["board","sprint"].includes(query.action)&&query.target&&onPinContext&&<button type="button" className="ui-button" onClick={()=>onPinContext({source:"jira",kind:query.action as "board"|"sprint",id:query.target,name:title})}>Use on dashboard</button>}{trail.length > 0 && <button type="button" onClick={() => { setAux("content"); back(); }} className="ui-button">{en.ui["← Back"]}</button>}<button type="button" onClick={() => setRevision((value) => value + 1)} disabled={pending || needsKey} className="ui-button">{pending?<ProcessingIndicator compact>Reading…</ProcessingIndicator>:en.ui["Refresh"]}</button></>} />
    {(projectContext || boardContext) && <nav className="page-tabs" aria-label={en.ui["Resource sections"]}>
      {projectContext && <><button type="button" aria-pressed={query.action === "project" && aux === "content"} onClick={() => navigate("project", projectContext)}>{en.ui["Issues"]}</button><button type="button" aria-pressed={query.action === "releases" && aux === "content"} onClick={() => navigate("releases", projectContext)}>{en.ui["Releases"]}</button><button type="button" aria-pressed={query.action === "search" && aux === "content"} onClick={() => navigate("search", "", `project = "${projectContext}" AND resolution = Unresolved ORDER BY Rank ASC`)}>{en.ui["Backlog"]}</button></>}
      {boardContext && <><button type="button" aria-pressed={query.action === "board" && aux === "content"} onClick={() => navigate("board", boardContext)}>{en.ui["Board"]}</button><button type="button" aria-pressed={query.action === "backlog" && aux === "content"} onClick={() => navigate("backlog", boardContext)}>{en.ui["Backlog"]}</button><button type="button" aria-pressed={query.action === "sprints" && aux === "content"} onClick={() => navigate("sprints", boardContext)}>{en.ui["Sprints"]}</button></>}
      {data.mode === "live" && <button type="button" aria-pressed={aux === "configuration"} onClick={() => setAux("configuration")}>{en.ui["Configuration"]}</button>}
    </nav>}
    {aux === "configuration" ? <ConfigurationPanel embedded target={projectContext ? { type: "project", key: projectContext } : boardContext ? { type: "board", key: boardContext } : undefined} /> : <>
    {view === "search" ? queryForm : ["reports", "time"].includes(view) && <details className="advanced-query"><summary>{en.ui["Advanced query"]}</summary>{queryForm}</details>}
    {view === "activity" && <form className="activity-lookup" onSubmit={(event) => { event.preventDefault(); navigate("activity", issueKey.trim().toUpperCase()); }}><label htmlFor="activity-key">{en.ui["Issue key"]}</label><div><input id="activity-key" placeholder={en.ui["e.g. ATLAS-241"]} value={issueKey} onChange={(event) => setIssueKey(event.target.value)} required className="ui-input" /><button disabled={pending} className="primary-button">{en.ui["View history"]}</button></div></form>}
    {message && <p role="status" className="inline-message">{message}</p>}
    {error && <div role="alert" className="inline-error">{error}<button type="button" className="text-action" onClick={() => setRevision((value) => value + 1)}>{en.ui["Try again"]}</button></div>}
    {view === "activity" && <RecentIssuePicker issues={recentKeys} onPick={(key) => { setIssueKey(key); navigate("activity", key); }} />}
    {needsKey && <EmptyResults title={en.ui["Find an issue’s history"]} description={en.ui["Enter an issue key, or pick a recent issue above, to see its journey."]} />}
    {pending&&directory&&result&&<ProcessingIndicator compact>Refreshing directory…</ProcessingIndicator>}
    {pending&&!(directory&&result) && <div role="status" aria-label={en.ui["Loading Jira results"]} className="loading-panel"><span className="sr-only">{en.ui["Loading from Jira…"]}</span>{[0, 1, 2, 3, 4].map((index) => <div key={index} className="skeleton-row"><span /><div><i /><i /></div></div>)}</div>}
    {result && (directory||!pending&&!error) && <>
      {!directory&&result.metrics && <MetricStrip items={(INSIGHT_ACTIONS.includes(query.action) ? result.metrics.slice(0, 4) : result.metrics).map((metric) => ({ ...metric }))} />}
      {!directory&&(result.rows.length > 0 || result.issues.length > 0) && !(query.action === "epics" && result.tree?.length) && query.action !== "activity" && <div className="clean-toolbar">
        {!scrumMode&&<input type="search" aria-label={en.ui["Filter this page"]} value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={query.action === "projects" ? "Find a project…" : query.action === "boards" ? "Find a board…" : "Filter this page…"} className="ui-input toolbar-search" />}
        {!scrumMode&&result.issues.length > 0 && query.action !== "reports" && <select aria-label={en.ui["Filter by status"]} className="ui-input" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">{en.ui["All statuses"]}</option>{[...new Set(result.issues.map((issue) => issue.status))].sort().map((value) => <option key={value}>{value}</option>)}</select>}
        {scrumResource&&<div className="segmented-control"><button type="button" aria-pressed={boardLayout==="scrum"} onClick={()=>setBoardLayout("scrum")}>Daily scrum</button><button type="button" aria-pressed={boardLayout === "board"} onClick={() => setBoardLayout("board")}>{en.ui["Board"]}</button><button type="button" aria-pressed={boardLayout === "list"} onClick={() => setBoardLayout("list")}>{en.ui["List"]}</button></div>}
        {scrumMode&&<Standup items={result.issues} now={now} onOpen={onIssue} site={data.mode==="live"?data.site:""}/>}
        {!scrumMode&&<button type="button" aria-pressed={compact} onClick={() => setCompact((value) => !value)} className="ui-button">{compact ? "Comfortable" : "Compact"}</button>}
        {!scrumMode&&(filter || status) && <button type="button" onClick={() => { setFilter(""); setStatus(""); }} className="text-action">{en.ui["Clear"]}</button>}
        {!scrumMode&&<span className="toolbar-count" role="status">{result.issues.length && !["reports", "epics"].includes(query.action) ? issues.length : rows.length}{en.ui[" shown"]}</span>}
      </div>}
      {query.action === "reports" && <ReportSummary rows={rows} />}
      {query.action === "time" && issues.length > 0 && <TimeBudget issues={issues} onOpen={onIssue} />}
      {!scrumMode&&INSIGHT_ACTIONS.includes(query.action) && issues.length > 0 && <IssueInsights issues={issues} now={now} onOpen={onIssue} scope={`${issues.length} loaded issue${issues.length === 1 ? "" : "s"}${result.next ? " on this page" : ""}`} />}
      {directory?<ProjectDirectory key={query.action+query.cursor} rows={result.rows} action={query.action as "projects"|"boards"} site={data.mode==="live"?data.site:""} stats={projectStats} onNavigate={navigate}/>:query.action === "epics" && result.tree?.length ? <HierarchyTree site={data.mode === "live" ? data.site : ""} items={result.tree} now={now} onOpen={onIssue} /> : query.action === "activity" && rows.length > 0 ? <ActivityStory rows={rows} now={now} /> : rows.length > 0 && query.action !== "reports" && <ResourceResults site={data.mode === "live" ? data.site : ""} rows={rows} action={query.action} onNavigate={navigate} projectStats={query.action === "projects" ? projectStats : undefined} now={now} />}
      {scrumMode?<DailyScrumWorkspace key={query.action+query.target+query.cursor} items={result.issues} now={now} onOpen={onIssue} site={data.mode==="live"?data.site:""} coverage={`${result.issues.length} tickets loaded on this page${result.total!=null?` of ${result.total} total`:""}. ${result.next?"More pages are available below.":"No next page returned."}`}/>:scrumResource && boardLayout === "board" && issues.length > 0 ? <KanbanResults site={data.mode === "live" ? data.site : ""} columns={boardColumns} issues={issues} onOpen={onIssue} now={now} /> : issues.length > 0 && !["epics", "reports"].includes(query.action) && <IssueTable site={data.mode === "live" ? data.site : ""} issues={issues} onOpen={onIssue} now={now} time={view === "time"} caption={title} />}
      {!directory&&!scrumMode&&rows.length === 0 && issues.length === 0 && <EmptyResults title={filter || status ? "No matching results" : "No results in this view"} description={filter || status ? "Try another search or clear your filters." : "Jira returned no records for this selection."} action={(filter || status) && <button type="button" className="ui-button" onClick={() => { setFilter(""); setStatus(""); }}>{en.ui["Clear filters"]}</button>} />}
      <div className="clean-pagination"><span>{result.issues.length || result.rows.length}{en.ui[" fetched on this page"]}{result.total !== null ? ` · ${result.total} total` : ""}</span><div>{trail.length > 0 && <button type="button" onClick={back} className="ui-button">{en.ui["← Previous view"]}</button>}{result.next && <button type="button" disabled={pending} onClick={() => { setTrail((current) => [...current, query]); setResult(null); setFilter(""); setStatus(""); setQuery({ ...query, cursor: result.next! }); }} className="ui-button">{en.ui["Next page →"]}</button>}</div></div>
      {(result.description || result.notices.length > 0) && <details className="coverage-details"><summary>{en.ui["Scope and data coverage"]}</summary>{result.description && <p>{result.description}</p>}{result.notices.map((notice) => <p key={notice}>{notice}</p>)}</details>}
      {selected && <IssueDrawer key={selected.key} item={selected} data={data} onClose={() => setSelected(null)} />}
    </>}
    </>}
  </section>;
}
