"use client";
import { en } from "@/lib/i18n/en";
import type { ExplorerRow } from "@/lib/workspace-model";
import { formatAgo } from "@/lib/insights";
import { Avatar } from "./visuals";

const FIELD_EMOJI: [RegExp, string, string][] = [
  [/^status$/i, "🔁", "Status"], [/assignee/i, "👤", "Assignee"], [/priority/i, "🎯", "Priority"], [/due ?date/i, "📅", "Due date"],
  [/sprint/i, "🏃", "Sprint"], [/labels?/i, "🏷️", "Labels"], [/resolution/i, "✅", "Resolution"], [/description/i, "📝", "Description"],
  [/summary/i, "✏️", "Title"], [/story ?points|estimate/i, "🧮", "Estimate"], [/fix ?version|version/i, "📦", "Version"], [/comment/i, "💬", "Comment"],
  [/parent|epic/i, "🌳", "Parent"], [/attachment/i, "📎", "Attachment"], [/link/i, "🔗", "Link"], [/rank/i, "↕️", "Rank"],
];
function fieldInfo(raw: string) {
  const field = raw.replace(/ \(\d+\)$/, "");
  const match = FIELD_EMOJI.find(([pattern]) => pattern.test(field));
  return { field, emoji: match?.[1] ?? "🔧", label: match?.[2] ?? field };
}
type Change = { field: string; emoji: string; label: string; from: string; to: string };
function parse(rows: ExplorerRow[]) {
  return rows.map((row) => ({
    id: row.id, who: row.title, at: row.subtitle ?? "",
    changes: Object.entries(row.cells).map(([key, value]): Change => {
      const info = fieldInfo(key);
      const [from = "", to = ""] = String(value ?? "").split(" → ");
      return { ...info, from, to };
    }),
  })).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export function ActivityStory({ rows, now }: { rows: ExplorerRow[]; now: Date }) {
  const entries = parse(rows);
  if (!entries.length) return null;
  const statusMoves = entries.flatMap((entry) => entry.changes.filter((change) => change.label === "Status").map((change) => ({ ...change, at: entry.at, who: entry.who })));
  const journey: { status: string; back: boolean; at: string }[] = [];
  // A step is "backwards" when it returns to a status first reached earlier than the one it leaves.
  const firstSeen = new Map<string, number>();
  const note = (status: string) => { if (!firstSeen.has(status)) firstSeen.set(status, firstSeen.size); };
  for (const move of statusMoves) {
    if (!journey.length && move.from && move.from !== "Empty") { journey.push({ status: move.from, back: false, at: "" }); note(move.from); }
    const from = journey.at(-1)?.status ?? move.from;
    const back = firstSeen.has(move.to) && firstSeen.get(move.to)! < (firstSeen.get(from) ?? Infinity);
    note(move.to);
    journey.push({ status: move.to, back, at: move.at });
  }
  const backwards = journey.filter((step) => step.back).length;
  const reassignments = entries.flatMap((entry) => entry.changes).filter((change) => change.label === "Assignee" && change.from && change.from !== "Empty").length;
  const dueChanges = entries.flatMap((entry) => entry.changes).filter((change) => change.label === "Due date" && change.from && change.from !== "Empty").length;
  const people = [...new Set(entries.map((entry) => entry.who))];
  const last = entries.at(-1)!;
  const dwell = statusMoves.slice(0, -1).map((move, index) => ({ status: move.to, days: (Date.parse(statusMoves[index + 1].at) - Date.parse(move.at)) / 86_400_000 }));
  const longest = dwell.sort((a, b) => b.days - a.days)[0];
  const insights = [
    backwards > 0 && { emoji: "🏓", text: `Went backwards ${backwards} time${backwards === 1 ? "" : "s"}, revisiting a status it had already left.` },
    reassignments > 1 && { emoji: "🔄", text: `Reassigned ${reassignments} times. Frequent hand-offs often slow delivery.` },
    dueChanges > 0 && { emoji: "📅", text: `Due date moved ${dueChanges} time${dueChanges === 1 ? "" : "s"} after it was first set.` },
    longest && longest.days >= 3 && { emoji: "⌛", text: `Longest wait was ${Math.round(longest.days)} days in “${longest.status}”.` },
  ].filter(Boolean) as { emoji: string; text: string }[];

  return <div className="activity-story">
    <dl className="cute-cards">
      <div className="cute-card tone-lilac"><dt><span aria-hidden="true">{en.ui["📜"]}</span>{en.ui["Changes"]}</dt><dd>{entries.reduce((sum, entry) => sum + entry.changes.length, 0)}</dd><p>{en.ui["across "]}{entries.length}{en.ui[" updates"]}</p></div>
      <div className="cute-card tone-sky"><dt><span aria-hidden="true">{en.ui["🔁"]}</span>{en.ui["Status moves"]}</dt><dd>{statusMoves.length}</dd><p>{backwards ? `${backwards} went backwards` : "Always moving forward"}</p></div>
      <div className="cute-card tone-peach"><dt><span aria-hidden="true">{en.ui["👥"]}</span>{en.ui["People involved"]}</dt><dd>{people.length}</dd><p>{reassignments}{en.ui[" reassignment"]}{reassignments === 1 ? "" : "s"}</p></div>
      <div className="cute-card tone-mint"><dt><span aria-hidden="true">{en.ui["🕰️"]}</span>{en.ui["Last touched"]}</dt><dd className="cute-card-small">{formatAgo(last.at, now) || "—"}</dd><p>{en.ui["by "]}{last.who}</p></div>
    </dl>
    {journey.length > 1 && <section className="cute-panel">
      <h2>{en.ui["🗺️ Status journey"]}</h2>
      <p className="cute-panel-sub">{en.ui["Every status this issue passed through, in order. 🏓 marks a step backwards."]}</p>
      <ol className="journey">{journey.map((step, index) => <li key={index} className={step.back ? "is-back" : ""}>{index > 0 && <span className="journey-arrow" aria-hidden="true">{en.ui["→"]}</span>}<span className="journey-pill">{step.back && <span aria-label={en.ui["went backwards"]}>{en.ui["🏓 "]}</span>}{step.status}</span></li>)}</ol>
    </section>}
    {insights.length > 0 && <section className="cute-panel cute-anomalies"><h2>{en.ui["🕵️ What the history tells us"]}</h2><ul className="story-insights">{insights.map((item) => <li key={item.text}><span aria-hidden="true">{item.emoji}</span>{item.text}</li>)}</ul></section>}
    <section className="page-section">
      <header><div><h2>{en.ui["📖 Timeline"]}</h2><p>{en.ui["Newest first."]}</p></div></header>
      <ol className="story-timeline">{[...entries].reverse().map((entry) => <li key={entry.id}>
        <Avatar name={entry.who} size={32} />
        <div>
          <header><strong>{entry.who}</strong><time dateTime={entry.at} title={entry.at ? new Date(entry.at).toLocaleString() : ""}>{formatAgo(entry.at, now)}</time></header>
          <ul>{entry.changes.map((change, index) => <li key={index}><span className="story-field"><span aria-hidden="true">{change.emoji}</span>{change.label}</span>{change.from && change.from !== "Empty" && <><span className="story-from">{change.from}</span><span aria-hidden="true">{en.ui["→"]}</span></>}<span className="story-to">{change.to || "Empty"}</span></li>)}</ul>
        </div>
      </li>)}</ol>
    </section>
  </div>;
}

export function RecentIssuePicker({ issues, onPick }: { issues: { key: string; summary: string; type: string }[]; onPick: (key: string) => void }) {
  if (!issues.length) return null;
  return <div className="recent-picker"><p>{en.ui["Or pick one of your recent issues:"]}</p><div>{issues.slice(0, 8).map((issue) => <button type="button" key={issue.key} onClick={() => onPick(issue.key)} title={issue.summary}><b>{issue.key}</b><span>{issue.summary}</span></button>)}</div></div>;
}
