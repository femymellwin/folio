"use client";
import { en } from "@/lib/i18n/en";
import { sourceLabel, sourceIdentity,type SourceFilter } from "@/lib/sources";
import { useMemo, useState } from "react";
import { matchesQuickFilter, sortIssues, type QuickFilter, type IssueSort, openItems } from "@/lib/insights";
import type { DashboardData, WorkItem } from "@/lib/types";
import { useSavedIssues } from "./use-saved-issues";
import { IssueDrawer } from "./issue-drawer";
import { IssueTable } from "./issue-table";
import { EmptyResults } from "./page-ui";
import { groupWork, summarizeWork, type WorkGrouping } from "@/lib/work-presentation";
import { IssueInsights } from "./visuals";
type Shelf = "mine" | "waiting" | "watching" | "shipped" | "recent" | "saved";
const SHELVES: { id: Shelf; label: string }[] = [
  { id:"recent",label:"All personal" },
  { id: "mine", label: en.ui["Assigned to me"] }, { id: "waiting", label: en.ui["Reported by me"] },
  { id: "watching", label: en.ui["Watching"] }, { id: "shipped", label: en.ui["Completed"] },
  { id: "saved", label: en.ui["Saved"] },
];
export function ReadingDesk({ data, now, initialShelf = "mine",source="all" }: { data: DashboardData; now: Date; initialShelf?: Shelf;source?:SourceFilter }) {
  const [completed,setCompleted]=useState<WorkItem[]|null>(null),[completedState,setCompletedState]=useState("idle"),[completedError,setCompletedError]=useState("");
  const saved = useSavedIssues(JSON.stringify([data.mode, data.site, data.email]));
  const [shelf, setShelf] = useState<Shelf>(initialShelf);
  const [quick, setQuick] = useState<QuickFilter>("all");
  const [grouping, setGrouping] = useState<WorkGrouping>("none");
  const [sort, setSort] = useState<IssueSort>("attention");
  const [query, setQuery] = useState("");
  const [project, setProject] = useState("");
  const [picked, setPicked] = useState<WorkItem | null>(null);
  const all = useMemo(() => [...new Map([...data.issues, ...data.waiting, ...data.watching, ...data.shipped, ...data.library].map((item) => [sourceIdentity(item), item])).values()], [data]);
  const rowsFor = (value: Shelf) => value === "mine" ? openItems(data.issues) : value === "waiting" ? data.waiting : value === "watching" ? data.watching : value === "shipped" ? completed??[] : value === "saved" ? all.filter((issue) => saved.keys.includes(issue.key)) : data.library;
  const rows = rowsFor(shelf);
  const projectGroups = groupWork(rows, "project");
  const projectKeys = new Set(projectGroups.find(group => group.id === project)?.items.map(sourceIdentity) ?? []);
  const needle = query.trim().toLowerCase();
  const filtered = sortIssues(rows.filter((item) => matchesQuickFilter(item, quick, now) && (!project || projectKeys.has(sourceIdentity(item))) && (!needle || [item.key, item.summary, item.description, item.status, item.priority, item.assignee, item.reporter, item.projectName, ...item.labels, ...item.components].join(" ").toLowerCase().includes(needle))), sort, now);
  function chooseShelf(next: Shelf) { setShelf(next); setQuery(""); setProject(""); setQuick("all");if(next==="shipped"&&completedState!=="loading"&&(completed===null||completedState==="error")){setCompletedState("loading");setCompletedError("");void fetch("/api/dashboard?closed=1").then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error??"Could not read completed work.");setCompleted((body.shipped??[]).filter((item:WorkItem)=>source==="all"||(item.source??"jira")===source));const failed=body.sources?.status?.filter((entry:{source:string;health:string;message?:string})=>(source==="all"||entry.source===source)&&["error","stale"].includes(entry.health));if(failed?.length){setCompletedError(failed.map((entry:{message?:string})=>entry.message??"A completed-work read is unavailable.").join(" · "));setCompletedState("error");}else setCompletedState("ready");}).catch(error=>{setCompletedState("error");setCompletedError(error instanceof Error?error.message:"Could not load completed work.");});} }
  const groups = groupWork(filtered, grouping);
  const facts = summarizeWork(filtered, filtered, now);
  const copy = en.dataView;
  const active = query || project || quick !== "all";
  return <section className="work-list-page">
    <nav className="page-tabs" aria-label={en.ui["Issue collections"]}>{SHELVES.map((item) => <button type="button" key={item.id} aria-pressed={shelf === item.id} onClick={() => chooseShelf(item.id)}>{item.label}<span>{item.id==="shipped"&&completed===null?"On demand":rowsFor(item.id).length}</span></button>)}</nav>
    {shelf==="shipped"&&completedState==="loading"&&<p role="status" className="inline-message">Loading your recent completed work on request…</p>}{completedError&&shelf==="shipped"&&<p role="alert" className="inline-error">{completedError} <button type="button" className="text-action" onClick={()=>chooseShelf("shipped")}>Retry</button></p>}
    <div className="clean-toolbar"><input type="search" aria-label={en.ui["Search loaded issues"]} placeholder={en.ui["Search issues…"]} value={query} onChange={(event) => setQuery(event.target.value)} className="ui-input toolbar-search" /><select aria-label={en.ui["Project"]} value={project} onChange={(event) => setProject(event.target.value)} className="ui-input"><option value="">{en.ui["All projects"]}</option>{projectGroups.map(group => <option key={group.id} value={group.id}>{group.title} · {group.source === "ado" || group.source === "github" ? group.org : sourceLabel("jira")}</option>)}</select><select aria-label={en.ui["Issue filter"]} value={quick} onChange={(event) => setQuick(event.target.value as QuickFilter)} className="ui-input"><option value="all">{en.ui["All priorities & dates"]}</option><option value="overdue">{en.ui["Overdue"]}</option><option value="high">{en.ui["High priority"]}</option><option value="sprint">{en.ui["In sprint"]}</option></select><select aria-label={en.ui["Sort issues"]} value={sort} onChange={(event) => setSort(event.target.value as IssueSort)} className="ui-input"><option value="attention">{en.ui["Needs attention first"]}</option><option value="updated">{en.ui["Recently updated"]}</option><option value="due">{en.ui["Due date"]}</option><option value="title">{en.ui["Title A–Z"]}</option></select>{active && <button type="button" className="text-action" onClick={() => { setQuery(""); setProject(""); setQuick("all"); }}>{en.ui["Clear"]}</button>}<div className="collection-display-controls"><label>{copy.group}<select className="ui-input" value={grouping} onChange={event => setGrouping(event.target.value as WorkGrouping)}><option value="none">{copy.none}</option><option value="project">{copy.byProject}</option><option value="assignee">{copy.byOwner}</option><option value="source">{copy.bySource}</option></select></label></div></div>
    <dl className="selection-facts" aria-label={copy.selection}><div><dt>{copy.selection}</dt><dd>{filtered.length}</dd></div><div><dt>{copy.active}</dt><dd>{facts.counts.active}</dd></div><div><dt>{copy.overdue}</dt><dd>{facts.counts.overdue}</dd></div><div><dt>{copy.blocked}</dt><dd>{facts.counts.blocked}</dd></div></dl>

    <div className="list-summary"><p role="status">{filtered.length}{en.ui[" of "]}{rows.length}{en.ui[" loaded issues"]}</p><p>{shelf === "saved" ? "Saved on this browser" : shelf === "shipped" ? "Resolved in the last 14 days" : "Select an issue to view details"}</p></div>
    {filtered.length ? grouping === "none" ? <IssueTable site={data.mode === "live" ? data.site : ""} issues={filtered} onOpen={setPicked} now={now} signals savedKeys={saved.keys} caption={SHELVES.find(item => item.id === shelf)?.label} /> : <div className="work-groups">{groups.map(group => { const risk = summarizeWork(group.items, [], now); return <details key={group.id} className="work-group" open><summary><span>{group.title}<small>{group.context}</small></span><span className="group-facts">{group.items.length} {copy.issues}{risk.counts.overdue > 0 && <b>{risk.counts.overdue} overdue</b>}</span></summary><IssueTable site={data.mode === "live" ? data.site : ""} issues={group.items} onOpen={setPicked} now={now} signals savedKeys={saved.keys} caption={group.title}/></details>; })}</div> : shelf==="shipped"&&completedState==="loading"?null:<EmptyResults title={active ? "No matching issues" : "No issues in this collection"} description={active ? "Try changing your filters or search." : shelf === "saved" ? "Save an issue from its detail view to find it here." : "Choose another collection to see your work."} />}
    {filtered.length > 0 && <details className="coverage-details"><summary>{copy.breakdown}</summary><IssueInsights issues={filtered} now={now} onOpen={setPicked} scope={SHELVES.find(item => item.id === shelf)?.label ?? ""} /></details>}

    {picked && <IssueDrawer key={picked.key} item={picked} data={data} onClose={() => setPicked(null)} />}
  </section>;
}
