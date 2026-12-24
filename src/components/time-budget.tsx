"use client";
import { en } from "@/lib/i18n/en";
import type { WorkItem } from "@/lib/types";
import { typeEmoji } from "./visuals";

const hours = (seconds: number | null | undefined) => (seconds ?? 0) / 3600;
const fmt = (value: number) => (value >= 10 ? Math.round(value) : Math.round(value * 10) / 10) + "h";

export function TimeBudget({ issues, onOpen }: { issues: WorkItem[]; onOpen: (issue: WorkItem) => void }) {
  const rows = issues.map((issue) => {
    const estimate = hours(issue.estimateSeconds), spent = hours(issue.spentSeconds), remaining = hours(issue.remainingSeconds);
    const ratio = estimate ? spent / estimate : null;
    const mood = !estimate ? (spent ? "unplanned" : "none") : ratio! > 1.2 ? "over" : issue.statusCategory === "done" ? "done" : spent + remaining > estimate * 1.2 ? "trending" : "ok";
    return { issue, estimate, spent, remaining, ratio, mood };
  }).filter((row) => row.estimate || row.spent || row.remaining);
  if (!rows.length) return null;
  const total = { estimate: rows.reduce((sum, row) => sum + row.estimate, 0), spent: rows.reduce((sum, row) => sum + row.spent, 0), remaining: rows.reduce((sum, row) => sum + row.remaining, 0) };
  const finished = rows.filter((row) => row.issue.statusCategory === "done" && row.estimate);
  const accuracy = finished.length ? finished.reduce((sum, row) => sum + row.spent, 0) / finished.reduce((sum, row) => sum + row.estimate, 0) : null;
  const over = rows.filter((row) => row.mood === "over").length;
  const unplanned = rows.filter((row) => row.mood === "unplanned").length;
  const scale = Math.max(1, ...rows.map((row) => Math.max(row.estimate, row.spent + row.remaining)));
  const sorted = [...rows].sort((a, b) => (b.ratio ?? (b.spent ? 99 : 0)) - (a.ratio ?? (a.spent ? 99 : 0)));
  const MOOD: Record<string, [string, string]> = { over: ["💸", "Over budget"], trending: ["📈", "Heading over"], unplanned: ["❓", "No estimate"], done: ["✅", "Finished on budget"], ok: ["🙂", "On track"], none: ["", ""] };
  return <div className="time-budget">
    <dl className="cute-cards">
      <div className="cute-card tone-sky"><dt><span aria-hidden="true">{en.ui["🧮"]}</span>{en.ui["Estimated"]}</dt><dd>{fmt(total.estimate)}</dd><p>{rows.length}{en.ui[" issues with time data"]}</p></div>
      <div className="cute-card tone-lilac"><dt><span aria-hidden="true">{en.ui["⏱️"]}</span>{en.ui["Logged"]}</dt><dd>{fmt(total.spent)}</dd><p>{fmt(total.remaining)}{en.ui[" still remaining"]}</p></div>
      <div className="cute-card tone-peach"><dt><span aria-hidden="true">{en.ui["💸"]}</span>{en.ui["Over budget"]}</dt><dd>{over}</dd><p>{unplanned ? `${unplanned} logged with no estimate` : "All logged work was estimated"}</p></div>
      <div className="cute-card tone-mint"><dt><span aria-hidden="true">{en.ui["🎯"]}</span>{en.ui["Estimate accuracy"]}</dt><dd className="cute-card-small">{accuracy == null ? "—" : `${Math.round(accuracy * 100)}%`}</dd><p>{accuracy == null ? "No finished estimated work yet" : accuracy > 1.1 ? "Finished work took longer than planned" : accuracy < 0.9 ? "Finished work took less than planned" : "Estimates are spot on 👏"}</p></div>
    </dl>
    <section className="cute-panel">
      <h2>{en.ui["⏳ Estimate vs. reality"]}</h2>
      <p className="cute-panel-sub">{en.ui["Each bar is one issue. "]}<i className="tb-key tb-spent" />{en.ui[" logged "]}<i className="tb-key tb-remaining" />{en.ui[" remaining "]}<i className="tb-key tb-estimate" />{en.ui[" original estimate. Biggest overruns first."]}</p>
      <ul className="tb-list">{sorted.slice(0, 25).map((row) => <li key={row.issue.key}>
        <button type="button" onClick={() => onOpen(row.issue)} className="tb-name"><span aria-hidden="true">{typeEmoji(row.issue.type)}</span><span><small>{row.issue.key}</small>{row.issue.summary}</span></button>
        <span className="tb-bar" role="img" aria-label={`${fmt(row.spent)} logged, ${fmt(row.remaining)} remaining, estimate ${fmt(row.estimate)}`}>
          <i className={"tb-spent" + (row.mood === "over" ? " is-over" : "")} style={{ width: (row.spent / scale) * 100 + "%" }} />
          <i className="tb-remaining" style={{ width: (row.remaining / scale) * 100 + "%" }} />
          {row.estimate > 0 && <b className="tb-estimate" style={{ left: (row.estimate / scale) * 100 + "%" }} />}
        </span>
        <span className="tb-numbers">{fmt(row.spent)}{en.ui[" / "]}{row.estimate ? fmt(row.estimate) : "—"}</span>
        <span className={"tb-mood mood-" + row.mood}>{MOOD[row.mood][0]} {MOOD[row.mood][1]}</span>
      </li>)}</ul>
      {rows.length > 25 && <p className="cute-more">{en.ui["Showing the 25 most notable of "]}{rows.length}{en.ui[". The full table is below."]}</p>}
    </section>
  </div>;
}
