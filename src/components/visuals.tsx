"use client";
import { en } from "@/lib/i18n/en";
import { SourceBadge } from "./source-badge";
import { useId, useState, type ReactNode } from "react";
import type { WorkItem } from "@/lib/types";
import { ageBuckets, detectAnomalies, issueFlags, peopleLoad, type Anomaly } from "@/lib/anomalies";
import { SignaturePatternDefs, TextureOverlay } from "./signature-patterns";

const TYPE_EMOJI: [RegExp, string][] = [
  [/bug|defect|incident/i, "🐞"], [/epic/i, "⚡"], [/^feature$/i, "🧱"], [/impediment/i, "🚧"], [/user story|backlog item/i, "📖"], [/test/i, "🧪"], [/initiative|theme|objective/i, "🏔️"], [/sub-?task/i, "🧩"],
  [/story/i, "📖"], [/task/i, "✅"], [/spike|research/i, "🔬"], [/improvement|enhancement/i, "✨"],
];
export function typeEmoji(type: string) {
  return TYPE_EMOJI.find(([pattern]) => pattern.test(type))?.[1] ?? "📌";
}

const AVATAR_TONES = ["#8c4c6b", "#6553a4", "#246f59", "#975a32", "#3c669d", "#806517"];
export function Avatar({ name, size = 26 }: { name: string | null; size?: number }) {
  const label = name ?? "Unassigned";
  const initials = name ? name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() : "?";
  const tone = AVATAR_TONES[[...label].reduce((sum, char) => sum + char.charCodeAt(0), 0) % AVATAR_TONES.length];
  return <span className="cute-avatar" title={label} aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.4, background: name ? tone+"12" : "#f1f3f7", color: name ? tone : "#5e6c82" }}>{initials}</span>;
}

export const STATUS_COLORS = { new: "var(--chart-todo)", indeterminate: "var(--chart-active)", done: "var(--chart-done)" } as const;

/** Simple SVG donut. Segments with zero value are skipped. */
export function Donut({ segments, size = 120, label, sublabel, textured = true }: { segments: { value: number; color: string; name: string }[]; size?: number; label: ReactNode; sublabel?: string; textured?: boolean }) {
  const pattern = "folio-chart-" + useId().replace(/:/g, "");
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = 42, circumference = 2 * Math.PI * radius;
  let offset = 0;
  return <div className="cute-donut" style={{ width: size, height: size }} role="img" aria-label={segments.map((segment) => `${segment.name}: ${segment.value}`).join(", ")}>
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <SignaturePatternDefs id={pattern} scale={.6}/>
      <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--folio-subtle)" strokeWidth="14" />
      {total > 0 && segments.filter((segment) => segment.value > 0).map((segment) => {
        const length = (segment.value / total) * circumference;
        const geometry = {cx:50,cy:50,r:radius,fill:"none",strokeWidth:14,strokeDasharray:`${Math.max(0,length-2)} ${circumference}`,strokeDashoffset:-offset,transform:"rotate(-90 50 50)"};
        const node = <g key={segment.name}><circle {...geometry} stroke={segment.color}><title>{segment.name+": "+segment.value}</title></circle>{textured && <circle {...geometry} stroke={`url(#${pattern})`} pointerEvents="none"/>}</g>;
        offset += length;
        return node;
      })}
    </svg>
    <span><b>{label}</b>{sublabel && <small>{sublabel}</small>}</span>
  </div>;
}

export function MiniBar({ value, max, color = "var(--chart-info)" }: { value: number; max: number; color?: string }) {
  return <span className="cute-bar-track" aria-hidden="true"><i style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%`, background: color }}><TextureOverlay/></i></span>;
}

export function Progress({ pct, tone = "mint" }: { pct: number; tone?: "mint" | "lilac" | "peach" }) {
  return <span className={"cute-progress tone-bar-" + tone} aria-hidden="true"><i style={{ width: Math.max(0, Math.min(100, pct)) + "%" }}><TextureOverlay/></i></span>;
}

export function FlagIcons({ issue, now }: { issue: WorkItem; now: Date }) {
  const flags = issueFlags(issue, now);
  if (!flags.length) return null;
  return <span className="cute-flags">{flags.map((flag) => <span key={flag.id} title={`${flag.title}: ${flag.why}`} role="img" aria-label={flag.title}>{flag.emoji}</span>)}</span>;
}

export function PageGuide({ emoji, title = "How to read this page", points }: { emoji: string; title?: string; points: string[] }) {
  return <details className="cute-guide"><summary><span aria-hidden="true">{emoji}</span>{title}</summary><ul>{points.map((point) => <li key={point}>{point}</li>)}</ul></details>;
}

export function AnomalyPanel({ anomalies, onOpen, title = "🕵️ Things your board won't tell you", empty = "No anomalies spotted in this set. Lovely! 🌸" }: { anomalies: Anomaly[]; onOpen: (issue: WorkItem) => void; title?: string; empty?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const id = useId();
  return <section className="cute-panel cute-anomalies" aria-labelledby={id}>
    <h2 id={id}>{title}</h2>
    <p className="cute-panel-sub">{en.ui["Patterns spotted across these issues. Select a card to see which issues."]}</p>
    {anomalies.length ? <div className="cute-anomaly-grid">{anomalies.map((anomaly) => <div key={anomaly.id} className={"cute-anomaly sev-" + anomaly.severity}>
      <button type="button" aria-expanded={open === anomaly.id} onClick={() => setOpen(open === anomaly.id ? null : anomaly.id)}>
        <span className="cute-anomaly-emoji" aria-hidden="true">{anomaly.emoji}</span>
        <span className="cute-anomaly-copy"><strong>{anomaly.title}</strong><small>{anomaly.why}</small></span>
        <b>{anomaly.issues.length}</b>
      </button>
      {open === anomaly.id && <ul>{anomaly.issues.slice(0, 12).map((issue) => <li key={issue.key}><button type="button" onClick={() => onOpen(issue)}><span aria-hidden="true">{typeEmoji(issue.type)}</span><small>{issue.key}</small><SourceBadge item={issue} />{issue.summary}</button></li>)}{anomaly.issues.length > 12 && <li className="cute-more">{en.ui["+"]}{anomaly.issues.length - 12}{en.ui[" more"]}</li>}</ul>}
    </div>)}</div> : <p className="cute-panel-empty">{empty}</p>}
  </section>;
}

/** Pictorial summary for any set of issues: status donut, people, types, age, anomalies. */
export function IssueInsights({ issues, now, onOpen, scope }: { issues: WorkItem[]; now: Date; onOpen: (issue: WorkItem) => void; scope: string }) {
  if (!issues.length) return null;
  const todo = issues.filter((issue) => issue.statusCategory === "new" || issue.statusCategory === "undefined").length;
  const doing = issues.filter((issue) => issue.statusCategory === "indeterminate").length;
  const done = issues.filter((issue) => issue.statusCategory === "done").length;
  const people = peopleLoad(issues, now);
  const maxOpen = Math.max(1, ...people.map((person) => person.open + person.done));
  const types = [...issues.reduce((map, issue) => map.set(issue.type, (map.get(issue.type) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const ages = ageBuckets(issues, now);
  const maxAge = Math.max(1, ...ages.map((bucket) => bucket.count));
  const points = issues.filter((issue) => issue.storyPoints != null);
  const pointsDone = points.filter((issue) => issue.statusCategory === "done").reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0);
  const pointsTotal = points.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0);
  return <div className="cute-insight-board">
    <section className="cute-panel cute-status-panel">
      <h2>{en.ui["🍩 Where things stand"]}</h2>
      <p className="cute-panel-sub">{scope}</p>
      <div className="cute-donut-row">
        <Donut segments={[{ name: "To do", value: todo, color: STATUS_COLORS.new }, { name: "In progress", value: doing, color: STATUS_COLORS.indeterminate }, { name: "Done", value: done, color: STATUS_COLORS.done }]} label={`${Math.round((done / issues.length) * 100)}%`} sublabel="done" />
        <ul className="cute-legend">
          <li><i style={{ background: STATUS_COLORS.new }} />{en.ui["To do "]}<b>{todo}</b></li>
          <li><i style={{ background: STATUS_COLORS.indeterminate }} />{en.ui["In progress "]}<b>{doing}</b></li>
          <li><i style={{ background: STATUS_COLORS.done }} />{en.ui["Done "]}<b>{done}</b></li>
          {pointsTotal > 0 && <li className="cute-legend-note">{en.ui["🎯 "]}{pointsDone}{en.ui[" of "]}{pointsTotal}{en.ui[" story points done"]}</li>}
        </ul>
      </div>
    </section>
    <section className="cute-panel">
      <h2>{en.ui["🧑‍🤝‍🧑 Who's on it"]}</h2>
      <p className="cute-panel-sub">{en.ui["Open and done per person. 🏋️ means a much bigger pile than teammates."]}</p>
      <ul className="cute-people">{people.slice(0, 6).map((person) => <li key={person.name}>
        <Avatar name={person.name === "Unassigned" ? null : person.name} />
        <span className="cute-people-name">{person.name}{person.overloaded && <span title={en.ui["Carrying far more open work than the team average"]} aria-label={en.ui["Overloaded"]}>{en.ui[" 🏋️"]}</span>}</span>
        <span className="cute-stack cute-stack-thin" aria-hidden="true" style={{ width: `${((person.open + person.done) / maxOpen) * 100}%` }}>
          <span style={{ flexGrow: person.open - person.inProgress, background: STATUS_COLORS.new }} /><span style={{ flexGrow: person.inProgress, background: STATUS_COLORS.indeterminate }} /><span style={{ flexGrow: person.done, background: STATUS_COLORS.done }} />
        </span>
        <b>{person.open}<small>{en.ui[" open"]}</small></b>
      </li>)}</ul>
      {people.length > 6 && <p className="cute-more">{en.ui["+"]}{people.length - 6}{en.ui[" more people"]}</p>}
    </section>
    <section className="cute-panel">
      <h2>{en.ui["🧺 What kind of work"]}</h2>
      <div className="cute-type-chips">{types.map(([type, count]) => <span key={type}><span aria-hidden="true">{typeEmoji(type)}</span>{type}<b>{count}</b></span>)}</div>
      <h3 className="cute-subhead">{en.ui["⏳ How old is the open work?"]}</h3>
      <ul className="cute-age">{ages.map((bucket) => <li key={bucket.label}><span aria-hidden="true">{bucket.emoji}</span><span>{bucket.label}</span><MiniBar value={bucket.count} max={maxAge} color={bucket.max > 28 ? "#ffc9a8" : "#b8e6d2"} /><b>{bucket.count}</b></li>)}</ul>
    </section>
    <AnomalyPanel anomalies={detectAnomalies(issues, now)} onOpen={onOpen} />
  </div>;
}

/** Small multi-line trend chart for observed snapshots. */
export function TrendChart({ series, labels, height = 160 }: { series: { name: string; color: string; values: number[] }[]; labels: string[]; height?: number }) {
  const count = labels.length;
  if (count < 2) return null;
  const max = Math.max(1, ...series.flatMap((line) => line.values));
  const width = 600, pad = 24;
  const x = (index: number) => pad + (index / (count - 1)) * (width - pad * 2);
  const y = (value: number) => height - pad - (value / max) * (height - pad * 2);
  return <figure className="cute-trend">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={series.map((line) => `${line.name}: ${line.values.at(0)} to ${line.values.at(-1)}`).join("; ")}>
      {[0, 0.5, 1].map((tick) => <g key={tick}><line x1={pad} x2={width - pad} y1={y(max * tick)} y2={y(max * tick)} stroke="#f0eaf9" /><text x={4} y={y(max * tick) + 4} fontSize="10" fill="#a197bb">{Math.round(max * tick)}</text></g>)}
      {series.map((line) => <g key={line.name}>
        <polyline fill="none" stroke={line.color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" points={line.values.map((value, index) => `${x(index)},${y(value)}`).join(" ")} />
        {line.values.map((value, index) => <circle key={index} cx={x(index)} cy={y(value)} r="3.5" fill="#fff" stroke={line.color} strokeWidth="2"><title>{`${labels[index]} · ${line.name}: ${value}`}</title></circle>)}
      </g>)}
      <text x={pad} y={height - 4} fontSize="10" fill="#a197bb">{labels[0]}</text>
      <text x={width - pad} y={height - 4} fontSize="10" fill="#a197bb" textAnchor="end">{labels.at(-1)}</text>
    </svg>
    <figcaption className="chart-legend">{series.map((line) => <span key={line.name}><i style={{ background: line.color }} />{line.name}{en.ui[": "]}{line.values.at(-1)}</span>)}</figcaption>
  </figure>;
}
