import { en } from "@/lib/i18n/en";
import type { ExplorerRow } from "@/lib/workspace-model";
import { Avatar } from "./visuals";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function ReportSummary({ rows, scopeLabel = "Current result page", limit, onShowAll }: { rows: ExplorerRow[]; scopeLabel?: string; limit?: number; onShowAll?: () => void }) {
  const days = rows.filter(row => DAY.test(row.id)).sort((a,b) => a.id.localeCompare(b.id));
  const people = rows.filter(row => !DAY.test(row.id)).map(row => ({
    id: row.id, name: row.title, open: Number(row.cells.Open ?? 0), done: Number(row.cells.Completed ?? 0), overdue: Number(row.cells.Overdue ?? 0),
    hours: row.cells["Hours logged"] != null ? Number(row.cells["Hours logged"]) : null,
  })).sort((a,b) => b.open - a.open || b.overdue - a.overdue || a.name.localeCompare(b.name));
  const hasHours = people.some(person => person.hours != null);
  const maximum = Math.max(1, ...people.map(person => person.open));
  const shown = people.slice(0,limit ?? people.length);
  const openTotal = people.reduce((sum,person) => sum + person.open,0);
  const overdueTotal = people.reduce((sum,person) => sum + person.overdue,0);
  const doneTotal = people.reduce((sum,person) => sum + person.done,0);
  const created = days.reduce((sum,day) => sum + Number(day.cells.Created ?? 0),0);
  const resolved = days.reduce((sum,day) => sum + Number(day.cells.Resolved ?? 0),0);
  const net = created - resolved;
  const maxDay = Math.max(1,...days.flatMap(row => [Number(row.cells.Created ?? 0),Number(row.cells.Resolved ?? 0)]));
  const period = days.length ? `${days[0].id} – ${days.at(-1)!.id}` : "No dated activity";
  return <div className="report-layout data-report-layout">
    <section className="report-panel cute-panel">
      <header className="report-data-heading"><h3>Work distribution</h3><span>{scopeLabel}</span></header>
      <p className="representation-note">Sorted by open issue count. Counts describe assigned work; they do not measure a person’s capacity.</p>
      <dl className="report-key-figures"><div><dt>Open now</dt><dd>{openTotal}</dd></div><div><dt>Of those, overdue</dt><dd className="due-overdue">{overdueTotal}</dd></div><div><dt>Completed in scope</dt><dd>{doneTotal}</dd></div></dl>
      {people.length ? <>
        <div className="data-table-wrap"><table className="clean-table workload-data-table"><caption className="sr-only">Work distribution · {scopeLabel}. Overdue issues are included in open counts.</caption><thead><tr><th>Assignee</th><th>Open now</th><th>Overdue</th><th>Completed in scope</th>{hasHours && <th>Hours logged</th>}</tr></thead><tbody>{shown.map(person => <tr key={person.id}><td><span className="workload-person"><Avatar name={person.name === "Unassigned" ? null : person.name} size={26}/><strong>{person.name}</strong></span><span className="workload-comparison" role="img" aria-label={`${person.open} open, including ${person.overdue} overdue; largest open count ${maximum}`}><i className="workload-risk" style={{width:Math.max(0,person.overdue)/maximum*100+"%"}}/><i style={{width:Math.max(0,person.open-person.overdue)/maximum*100+"%"}}/></span></td><td>{person.open}</td><td className={person.overdue ? "due-overdue" : ""}>{person.overdue}</td><td>{person.done}</td>{hasHours && <td>{person.hours == null ? "—" : person.hours.toFixed(1) + " h"}</td>}</tr>)}</tbody></table></div>
        <p className="representation-note">Overdue is a subset of open. Bars use the same scale for every person. Completed counts cover the selected dataset, not just the activity period.</p>
        {shown.length < people.length && <p className="representation-note">Showing {shown.length} of {people.length} people{onShowAll && <> · <button type="button" className="text-action" onClick={onShowAll}>View all team members →</button></>}</p>}
      </> : <p className="chart-empty">{en.ui["No workload data on this page."]}</p>}
    </section>
    <section className="report-panel cute-panel">
      <header className="report-data-heading"><h3>Created vs. resolved</h3><span>{period}</span></header>
      <p className="representation-note">Issue creation and resolution dates within {scopeLabel.toLowerCase()}.</p>
      <dl className="report-key-figures"><div><dt>Created</dt><dd>{created}</dd></div><div><dt>Resolved</dt><dd>{resolved}</dd></div><div><dt>Created − resolved</dt><dd>{net > 0 ? "+" : ""}{net}</dd></div></dl>
      {days.length ? <>
        <div className="chart-legend"><span><i style={{background:"var(--chart-info)"}}/>Created</span><span><i style={{background:"var(--chart-done)"}}/>Resolved</span><span>Scale: 0–{maxDay} issues/day</span></div>
        <div className="activity-chart exact-activity-chart" role="img" aria-label={`Daily issue counts, ${period}; maximum axis value ${maxDay}. Exact counts are in the table below.`}>{days.map((day,index) => <div key={day.id} className="day-column" title={`${day.id}: ${day.cells.Created} created, ${day.cells.Resolved} resolved`}><div className="day-bars"><span style={{background:"var(--chart-info)",height:Number(day.cells.Created??0)/maxDay*100+"%"}}/><span style={{background:"var(--chart-done)",height:Number(day.cells.Resolved??0)/maxDay*100+"%"}}/></div><span>{index === 0 || index === days.length-1 || index % 3 === 0 ? day.id.slice(5) : "·"}</span></div>)}</div>
        <p className="representation-note">Net compares creations and resolutions only. Reopens, deletions and scope changes are not represented as backlog growth.</p>
        <details className="coverage-details"><summary>View exact daily counts</summary><div className="data-table-wrap"><table className="clean-table"><thead><tr><th>UTC date</th><th>Created</th><th>Resolved</th><th>Net</th></tr></thead><tbody>{days.map(day => <tr key={day.id}><td>{day.id}</td><td>{day.cells.Created}</td><td>{day.cells.Resolved}</td><td>{Number(day.cells.Created??0)-Number(day.cells.Resolved??0)}</td></tr>)}</tbody></table></div></details>
      </> : <p className="chart-empty">No dated activity in this result.</p>}
    </section>
  </div>;
}
