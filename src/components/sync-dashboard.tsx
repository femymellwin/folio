"use client";
import { en } from "@/lib/i18n/en";
import { useEffect, useRef, useState,type ReactNode } from "react";
import type { FullReport, SyncState } from "@/lib/sync-store";
import type { DashboardData, WorkItem } from "@/lib/types";
import { ReportSummary } from "./report-summary";
import { ConfigurationPanel } from "./configuration-panel";
import { PageHeading, PageNotes, MetricStrip, PageSection, EmptyResults } from "./page-ui";
import { IssueTable } from "./issue-table";
import { ResourceResults } from "./resource-results";
import { issueReport } from "@/lib/workspace-model";
import { IssueDrawer } from "./issue-drawer";
import { AnomalyPanel, Donut, TrendChart } from "./visuals";
import { detectAnomalies } from "@/lib/anomalies";

type Snapshot = { at: string; issues: number; open: number; overdue: number; done: number; startedAt: string; byProject: Record<string, { issues: number; open: number; overdue: number; done: number }> };
type Payload = { state: SyncState | null; workerAlive: boolean; report: FullReport | null; projects: string[]; snapshots: Snapshot[]; issues: WorkItem[]; next: boolean };
export function SyncDashboard({ data, mode = "sync",headingActions }: { data: DashboardData; headingActions?:ReactNode;mode?: "sync" | "reports" }) {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [status, setStatus] = useState<{ state: SyncState | null; workerAlive: boolean } | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [project, setProject] = useState("");
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState("overview");
  const [selected, setSelected] = useState<WorkItem | null>(null);
  const seen = useRef("");
  useEffect(() => {
    if (data.mode !== "live") return;
    const controller = new AbortController();
    let active = true;
    async function poll() {
      try {
        const response = await fetch("/api/sync?mode=status", { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Could not read sync status.");
        if (!active) return;
        setStatus(body);
        const stamp = body.state?.completedAt ?? "";
        if (stamp !== seen.current) { seen.current = stamp; setRevision((value) => value + 1); }
      } catch (cause) { if (active && !controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not read sync status."); }
    }
    void poll(); const timer = setInterval(poll, 5000);
    return () => { active = false; clearInterval(timer); controller.abort(); };
  }, [data.mode]);
  useEffect(() => {
    if (data.mode !== "live") return;
    const controller = new AbortController();
    fetch("/api/sync?" + new URLSearchParams({ project, page: String(page) }), { signal: controller.signal }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not load synced data.");
      if (!controller.signal.aborted) { setPayload(body); setError(""); }
    }).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load synced data."); });
    return () => controller.abort();
  }, [project, page, revision, data.mode]);
  async function command(action: string) {
    setPending(true); setError("");
    try {
      const response = await fetch("/api/sync", { method: "POST", headers: { "Content-Type": "application/json", "X-Folio-Action": "1" }, body: JSON.stringify({ action }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "Could not change sync settings.");
      setStatus(body); setRevision((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Sync request failed."); }
    finally { setPending(false); }
  }

  if (data.mode !== "live" && mode === "sync") return <div className="clean-page"><PageHeading title={en.ui["Data sync"]} description={en.ui["Keep Jira data and historical snapshots up to date."]} /><EmptyResults title={en.ui["Connect Jira to start syncing"]} description={en.ui["Background sync becomes available when you connect your own Jira account."]} /></div>;
  const demoIssues = [...new Map([...data.issues, ...data.shipped, ...data.waiting, ...data.watching, ...data.library].map((issue) => [issue.key, issue])).values()];
  const scopedDemo = demoIssues.filter((issue) => !project || issue.projectKey === project);
  const demo = issueReport(scopedDemo, new Date(data.fetchedAt));
  const sampleReport: FullReport = {
    at: data.fetchedAt, startedAt: data.fetchedAt, count: scopedDemo.length, projects: [...new Set(demoIssues.map((issue) => issue.projectKey))],
    workload: demo.groups.map(([name, values]) => ({ name, ...values })), daily: demo.days.map(([day, values]) => ({ day, ...values })),
    byProject: [], history: { complete: 0, worklogs: 0, comments: 0, total: scopedDemo.length }, cycleDays: null, cycleCount: 0, hours: { estimated: 0, logged: 0, remaining: 0 },
  };
  const content = data.mode === "sample" ? { report: sampleReport, projects: sampleReport.projects, issues: scopedDemo.slice(page * 100, (page + 1) * 100), snapshots: [] as Snapshot[], next: (page + 1) * 100 < scopedDemo.length } : payload;
  const state = status?.state ?? payload?.state;
  const report = content?.report;
  const reportRows = report ? [
    ...report.workload.map((person) => ({ id: "person:" + person.name, title: person.name, cells: { Open: person.open, Completed: person.done, Overdue: person.overdue, "Hours logged": person.hours.toFixed(1) } })),
    ...report.daily.map((day) => ({ id: day.day, title: day.day, cells: { Created: day.created, Resolved: day.resolved } })),
  ] : [];
  const phase = !state ? "Not started" : !state.enabled ? "Paused" : state.phase === "idle" ? "Scheduled" : state.phase === "issues" ? "Collecting issues" : state.phase === "details" ? "Collecting details & configuration" : "Needs attention";
  const tabs = mode === "reports" ? [["overview", "Overview"], ["workload", "Team workload"], ["history", "Historical snapshots"]] : [["overview", "Status"], ["issues", "Issue library"], ["configuration", "Configuration"], ["history", "Historical snapshots"]];
  const projectSelect = <label className="scope-select">{en.ui["Project"]}<select className="ui-input" aria-label={en.ui["Report project"]} value={project} onChange={(event) => { setProject(event.target.value); setPage(0); }}><option value="">{en.ui["All projects"]}</option>{(content?.projects ?? []).map((key) => <option key={key}>{key}</option>)}</select></label>;
  return <section className="clean-page">
    <PageHeading title={mode === "reports" ? "Reports" : "Data sync"} description={mode === "reports" ? data.mode === "sample" ? "Workload and delivery metrics from the sample workspace." : "Workload, delivery, and trends across your full synced dataset." : "Manage background collection and inspect the synced Jira data."} details={mode === "reports" ? <PageNotes points={["Team workload bars: pink is overdue, purple is open, green is completed. 🏋️ marks someone carrying far more than the team average.", "The flow panel tells you if new work is arriving faster than it gets finished.", "Anomaly cards list patterns Jira doesn't surface, like urgent work never started or done issues without a resolution."]} /> : <PageNotes points={["Sync copies your Jira issues, history, worklogs and comments here so reports can cover everything, not just one page.", "The ring shows how far the detail collection has got. Coverage bars show which details are complete.", "Historical snapshots are taken after each sync, so the trend line grows over time."]} />} actions={<>{headingActions}{mode === "sync" && <><button type="button" disabled={pending} onClick={() => void command("start")} className="primary-button">{pending ? "Updating…" : "Sync now"}</button><button type="button" disabled={pending || !state} onClick={() => void command(state?.enabled ? "pause" : "resume")} className="ui-button">{state?.enabled ? "Pause" : "Resume"}</button></>}<button type="button" className="ui-button" onClick={() => setRevision((value) => value + 1)}>{en.ui["Refresh"]}</button></>} />
    {error && <p role="alert" className="inline-error">{error}</p>}

    <nav className="page-tabs" aria-label={mode === "reports" ? "Report sections" : "Sync sections"}>{tabs.map(([value, label]) => <button type="button" key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>{label}</button>)}</nav>
    {mode === "reports" && <div className="report-scope-row">{projectSelect}<span>{report ? report.count + " issues in this scope" : "Loading report data…"}</span></div>}
    {mode === "reports" && report && <MetricStrip items={[
      { label: en.ui["Total issues"], value: report.count },
      { label: en.ui["Open"], value: report.workload.reduce((sum, row) => sum + row.open, 0) },
      { label: en.ui["Overdue"], value: report.workload.reduce((sum, row) => sum + row.overdue, 0), tone: "metric-warning" },
      { label: en.ui["Average cycle time"], value: report.cycleDays == null ? "—" : report.cycleDays.toFixed(1) + " days", hint: report.cycleCount ? report.cycleCount + " resolved issues with complete history" : "No complete cycle-time data" },
    ]} />}
    {mode === "reports" && tab === "overview" && report && <ReportSummary rows={reportRows} scopeLabel={data.mode === "sample" ? "Sample workspace" : "All synced issues in scope"} limit={8} onShowAll={() => setTab("workload")} />}
    {mode === "reports" && tab === "overview" && content && content.issues.length > 0 && <AnomalyPanel anomalies={detectAnomalies(content.issues, new Date(data.fetchedAt))} onOpen={setSelected} title={content.next ? `🕵️ Anomalies in the first ${content.issues.length} issues` : "🕵️ Things Jira won't tell you"} />}
    {mode === "reports" && tab === "workload" && report && <><MetricStrip items={[{ label: en.ui["Estimated time"], value: data.mode === "sample" ? "—" : report.hours.estimated.toFixed(1) + " h" }, { label: en.ui["Logged time"], value: data.mode === "sample" ? "—" : report.hours.logged.toFixed(1) + " h" }, { label: en.ui["Remaining time"], value: data.mode === "sample" ? "—" : report.hours.remaining.toFixed(1) + " h" }]} /><PageSection title={en.ui["Team workload"]} description={en.ui["Assigned work across all issues in the selected scope."]}><ResourceResults action="reports" rows={reportRows.filter((row) => row.id.startsWith("person:"))} onNavigate={() => {}} /></PageSection></>}
    {mode === "sync" && tab === "overview" && <PageSection title={en.ui["Sync status"]} actions={<span className="status-badge">{phase}</span>}>
      <div className="sync-status-body"><div className="sync-visual"><Donut size={130} segments={[{ name: "Details collected", value: state?.detailCount ?? 0, color: "#a58bff" }, { name: "Still to collect", value: Math.max(0, (state?.issueCount ?? 0) - (state?.detailCount ?? 0)), color: "#f3eefb" }]} label={state?.issueCount ? Math.round(((state.detailCount ?? 0) / state.issueCount) * 100) + "%" : "—"} sublabel="details" /><div><p className="sync-phase"><span aria-hidden="true">{!state ? "😴" : !state.enabled ? "⏸️" : state.phase === "idle" ? "✅" : state.error ? "⚠️" : "🔄"}</span>{phase}</p><p className="cute-panel-sub">{status?.workerAlive || payload?.workerAlive ? "🟢 Background service is running" : "🔴 Background service is offline. Restart the app to resume syncing."}</p></div></div><dl className="sync-facts"><div><dt>{en.ui["Issues collected"]}</dt><dd>{state?.issueCount ?? 0}</dd></div><div><dt>{en.ui["Issues processed for details"]}</dt><dd>{state?.detailCount ?? 0}</dd></div><div><dt>{en.ui["Last completed sync"]}</dt><dd>{state?.completedAt ? new Date(state.completedAt).toLocaleString() : "Not completed yet"}</dd></div><div><dt>{en.ui["Background service"]}</dt><dd>{status?.workerAlive || payload?.workerAlive ? "Online" : "Offline"}</dd></div></dl>{state?.phase === "details" && state.issueCount > 0 && <progress aria-label={en.ui["Issue detail collection"]} max={state.issueCount} value={state.detailCount} />}{state?.error && <p role="alert" className="inline-error">{state.error}</p>}<p>{en.ui["Background sweeps repeat 15 minutes after completion. Reports use the last completed dataset while collection is running."]}</p>
      </div>
      {report && <div className="sync-coverage"><h3>{en.ui["📦 Published data coverage"]}</h3><p className="cute-panel-sub">{en.ui["How many synced issues have every page of each detail type. Gaps usually mean permissions or a Jira limit."]}</p><ul className="coverage-bars">{([["📜", "History", report.history.complete], ["⏱️", "Worklogs", report.history.worklogs], ["💬", "Comments", report.history.comments]] as const).map(([emoji, name, value]) => { const pct = report.history.total ? Math.round((value / report.history.total) * 100) : 0; return <li key={name}><span aria-hidden="true">{emoji}</span><span>{name}</span><span className="cute-progress tone-bar-mint"><i style={{ width: pct + "%" }} /></span><b>{value}{en.ui[" / "]}{report.history.total}</b><small>{pct}{en.ui["%"]}</small></li>; })}</ul></div>}
    </PageSection>}
    {mode === "sync" && tab === "issues" && <><div className="clean-toolbar">{projectSelect}<span className="toolbar-count">{en.ui["Page "]}{page + 1}{en.ui[" · up to 100 issues"]}</span></div>{content?.issues.length ? <IssueTable site={data.mode === "live" ? data.site : ""} issues={content.issues} onOpen={setSelected} now={new Date(data.fetchedAt)} caption={en.ui["Synced issue library"]} /> : <EmptyResults title={en.ui["No synced issues in this scope"]} description={en.ui["Complete a sync or choose another project."]} />}<div className="clean-pagination"><span>{report?.count ?? 0}{en.ui[" issues in scope"]}</span><div><button type="button" disabled={page === 0} onClick={() => setPage((value) => value - 1)} className="ui-button">{en.ui["Previous"]}</button><button type="button" disabled={!content?.next} onClick={() => setPage((value) => value + 1)} className="ui-button">{en.ui["Next page →"]}</button></div></div></>}
    {mode === "sync" && tab === "configuration" && <ConfigurationPanel embedded stamp={state?.completedAt} />}
    {tab === "history" && <PageSection title={en.ui["Historical snapshots"]} description={en.ui["Observed totals recorded after completed syncs."]}>
      {content && content.snapshots.length > 1 && (() => { const points = content.snapshots.map((snapshot) => project ? snapshot.byProject[project] ?? { issues: 0, open: 0, overdue: 0, done: 0 } : snapshot); const first = points[0], last = points.at(-1)!; return <section className="cute-panel trend-panel"><h2>{en.ui["📈 How the backlog moved"]}</h2><p className="cute-panel-sub">{en.ui["Open went from "]}{first.open}{en.ui[" to "]}{last.open}{en.ui[" and overdue from "]}{first.overdue}{en.ui[" to "]}{last.overdue}{en.ui[" across "]}{points.length}{en.ui[" snapshots. "]}{last.open > first.open ? "Work is piling up 📈" : last.open < first.open ? "The backlog is shrinking 🎉" : "Holding steady ⚖️"}</p><TrendChart labels={content.snapshots.map((snapshot) => new Date(snapshot.at).toLocaleDateString())} series={[{ name: "Open", color: "#a58bff", values: points.map((value) => value.open) }, { name: "Overdue", color: "#ff8fa3", values: points.map((value) => value.overdue) }, { name: "Completed", color: "#6fcf9f", values: points.map((value) => value.done) }]} /></section>; })()}
      {content?.snapshots.length ? <div className="data-table-wrap"><table className="clean-table"><thead><tr>{["Captured", "Total issues", "Open", "Overdue", "Completed"].map((name) => <th key={name}>{name}</th>)}</tr></thead><tbody>{[...content.snapshots].reverse().map((snapshot) => { const values = project ? snapshot.byProject[project] ?? { issues: 0, open: 0, overdue: 0, done: 0 } : snapshot; return <tr key={snapshot.at}><td>{new Date(snapshot.at).toLocaleString()}</td>{[values.issues, values.open, values.overdue, values.done].map((value, index) => <td key={index}>{value}</td>)}</tr>; })}</tbody></table></div> : <EmptyResults title={en.ui["No historical snapshots yet"]} description={en.ui["Snapshots appear after the first completed live sync."]} />}
    </PageSection>}
    {mode === "reports" && !report && <EmptyResults title={en.ui["No completed sync yet"]} description={en.ui["Open Sync & history to collect the first dataset for reports."]} />}
    {mode === "reports" && report && <details className="coverage-details"><summary>{en.ui["Report scope and definitions"]}</summary><p>{data.mode === "sample" ? "These figures use example issues. Connect Jira for live synced reports." : "Totals cover every synced issue in the selected scope. No fixed history sample is used."}{en.ui[" Cycle time runs from the first recorded move into an in-progress status through resolution; incomplete histories are excluded. Daily activity counts issue creation and resolution dates."]}</p><p>{en.ui["Complete histories: "]}{report.history.complete}{en.ui["/"]}{report.history.total}{en.ui[" · worklogs: "]}{report.history.worklogs}{en.ui["/"]}{report.history.total}{en.ui[" · comments: "]}{report.history.comments}{en.ui["/"]}{report.history.total}{en.ui["."]}</p></details>}
    {selected && <IssueDrawer key={selected.key} item={selected} data={data} onClose={() => setSelected(null)} />}
  </section>;
}
