"use client";
import { issueTargetUrl } from "@/lib/external-links";
import { en } from "@/lib/i18n/en";
import { SourceBadge } from "./source-badge";
import { useMemo, useState, type ReactNode } from "react";
import type { WorkItem } from "@/lib/types";
import { buildHierarchy, flatten, LEVEL_EMOJI, type TreeNode } from "@/lib/hierarchy";
import { dueLabel, daysFromToday } from "@/lib/insights";
import { Avatar, Donut, FlagIcons, Progress, STATUS_COLORS } from "./visuals";

type Mode = "all" | "problems" | "open";
const GENERIC_WHY: Record<string, string> = {
  "closed-parent": "The parent is closed, but work below it is still open.",
  ready: "Every child is done, but the parent is still open.",
  empty: en.ui["Open, but nothing has been broken down under it yet."],
  "late-child": "Children are due after their parent's due date.",
  "parent-behind": "Children are moving, but the parent is still in To Do.",
};

export function HierarchyTree({ items, now, onOpen, site = "" }: { items: WorkItem[]; now: Date; onOpen: (issue: WorkItem) => void; site?: string }) {
  const roots = useMemo(() => buildHierarchy(items, now), [items, now]);
  const nodes = useMemo(() => flatten(roots), [roots]);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(nodes.filter((node) => node.level === "Story" || node.level === "Task" || node.level === "Bug").map((node) => node.item.key)));
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<Mode>("all");
  const levels = [...nodes.reduce((map, node) => map.set(node.level, (map.get(node.level) ?? 0) + 1), new Map<string, number>())];
  const containers = nodes.filter((node) => node.children.length > 0 || /Epic|Initiative|Feature/.test(node.level));
  const flagged = nodes.filter((node) => node.flags.length > 0);
  const flagCounts = [...flagged.flatMap((node) => node.flags).reduce((map, flag) => map.set(flag.id, { ...flag, count: (map.get(flag.id)?.count ?? 0) + 1 }), new Map<string, { id: string; emoji: string; title: string; why: string; count: number }>()).values()];
  const leaves = nodes.filter((node) => node.children.length === 0);
  const leafDone = leaves.filter((node) => node.item.statusCategory === "done").length;
  const leafDoing = leaves.filter((node) => node.item.statusCategory === "indeterminate").length;
  const loose = roots.filter((root) => root.children.length === 0 && !/Epic|Initiative|Feature/.test(root.level));

  const visible = (node: TreeNode): boolean => {
    const needle = search.trim().toLowerCase();
    const matches = !needle || [node.item.key, node.item.summary, node.item.assignee].join(" ").toLowerCase().includes(needle);
    if (!matches) return node.children.some(visible);
    if (mode === "all") return true;
    const self = mode === "problems" ? node.flags.length > 0 : node.item.statusCategory !== "done";
    return self || node.children.some(visible);
  };
  const toggle = (key: string) => setCollapsed((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });

  const render = (node: TreeNode, depth: number): ReactNode => {
    if (!visible(node)) return null;
    const isOpen = !!search.trim() || !collapsed.has(node.item.key);
    const overdue = node.item.statusCategory !== "done" && node.item.due && daysFromToday(node.item.due, now) < 0;
    return <li key={node.item.key} className={"tree-node level-" + node.level.toLowerCase().replace(/[^a-z]/g, "")}>
      <div className="tree-row" style={{ paddingLeft: 10 + depth * 26 }}>
        {node.children.length ? <button type="button" className="tree-toggle" aria-expanded={isOpen} aria-label={(isOpen ? "Collapse " : "Expand ") + node.item.key} onClick={() => toggle(node.item.key)}>{isOpen ? "▾" : "▸"}</button> : <span className="tree-toggle tree-leaf" aria-hidden="true">{en.ui["•"]}</span>}
        <span className="tree-emoji" title={node.level} aria-hidden="true">{LEVEL_EMOJI[node.level] ?? "📌"}</span>
        <button type="button" className="tree-title" onClick={() => onOpen(node.item)}>
          <small>{node.item.key}{en.ui[" · "]}{node.level} <SourceBadge item={node.item} /></small>
          <strong>{node.item.summary}</strong>
        </button>
        <span className="tree-flags">{node.flags.map((flag) => <span key={flag.id} title={`${flag.title}: ${flag.why}`} role="img" aria-label={flag.title}>{flag.emoji}</span>)}<FlagIcons issue={node.item} now={now} /></span>
        {node.children.length > 0 ? <span className="tree-progress" title={`${node.rollup.done} of ${node.rollup.total} items below are done`}>
          <svg className="tree-progress-ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" /><circle cx="18" cy="18" r="15" pathLength="100" strokeDasharray={`${node.rollup.pct} 100`} /></svg><Progress pct={node.rollup.pct} tone={node.rollup.overdue ? "peach" : "mint"} />
          <small>{node.rollup.done}{en.ui["/"]}{node.rollup.total}{en.ui[" · "]}{node.rollup.pct}{en.ui["%"]}{node.rollup.points ? ` · ${node.rollup.points} pts` : ""}</small>
        </span> : <span className="tree-progress"><small className={overdue ? "due-overdue" : ""}>{node.item.due ? dueLabel(node.item.due, now) : ""}</small></span>}
        <span className={"status-badge status-" + node.item.statusCategory}>{node.item.status}</span>
        <Avatar name={node.item.assignee} size={24} />
        {issueTargetUrl(node.item,site) && <a className="row-open-button" href={issueTargetUrl(node.item,site)!} title={issueTargetUrl(node.item,site)!} target="_blank" rel="noopener noreferrer" aria-label={"Open " + node.item.key + " in source"}>↗</a>}
      </div>
      {node.children.length > 0 && isOpen && <ul>{node.children.map((child) => render(child, depth + 1))}</ul>}
    </li>;
  };

  return <div className="hierarchy">
    <div className="cute-insight-board hierarchy-summary">
      <section className="cute-panel cute-status-panel">
        <h2>{en.ui["🌳 Hierarchy at a glance"]}</h2>
        <p className="cute-panel-sub">{en.ui["Progress counts the lowest-level work items, so big epics don't hide unfinished tasks."]}</p>
        <div className="cute-donut-row">
          <Donut segments={[{ name: "To do", value: leaves.length - leafDone - leafDoing, color: STATUS_COLORS.new }, { name: "In progress", value: leafDoing, color: STATUS_COLORS.indeterminate }, { name: "Done", value: leafDone, color: STATUS_COLORS.done }]} label={`${leaves.length ? Math.round((leafDone / leaves.length) * 100) : 0}%`} sublabel="delivered" />
          <ul className="cute-legend">{levels.map(([level, count]) => <li key={level}><span aria-hidden="true">{LEVEL_EMOJI[level] ?? "📌"}</span>{level}<b>{count}</b></li>)}</ul>
        </div>
      </section>
      <section className="cute-panel">
        <h2>{en.ui["🩺 Hierarchy health"]}</h2>
        <p className="cute-panel-sub">{en.ui["Structural problems that are hard to see in Jira's flat lists."]}</p>
        {flagCounts.length ? <ul className="hierarchy-health">{flagCounts.map((flag) => <li key={flag.id}><span aria-hidden="true">{flag.emoji}</span><span><strong>{flag.title}</strong><small>{GENERIC_WHY[flag.id] ?? flag.why}</small></span><b>{flag.count}</b></li>)}</ul> : <p className="cute-panel-empty">{en.ui["The structure looks healthy 🌸"]}</p>}
        {loose.length > 0 && <p className="cute-panel-sub">{en.ui["🧷 "]}{loose.length}{en.ui[" loaded item"]}{loose.length === 1 ? " has" : "s have"}{en.ui[" no parent in this view."]}</p>}
      </section>
    </div>
    <div className="clean-toolbar"><input type="search" aria-label={en.ui["Search backlog hierarchy"]} className="ui-input toolbar-search" placeholder={en.ui["Find an epic, story, task or person…"]} value={search} onChange={event => setSearch(event.target.value)} />
      <div className="segmented-control" role="group" aria-label={en.ui["Show"]}>
        <button type="button" aria-pressed={mode === "all"} onClick={() => setMode("all")}>{en.ui["Everything"]}</button>
        <button type="button" aria-pressed={mode === "open"} onClick={() => setMode("open")}>{en.ui["Open only"]}</button>
        <button type="button" aria-pressed={mode === "problems"} onClick={() => setMode("problems")}>{en.ui["Problems only ("]}{flagged.length}{en.ui[")"]}</button>
      </div>
      <button type="button" className="ui-button" onClick={() => setCollapsed(new Set())}>{en.ui["Expand all"]}</button>
      <button type="button" className="ui-button" onClick={() => setCollapsed(new Set(containers.map((node) => node.item.key)))}>{en.ui["Collapse all"]}</button>
      <span className="toolbar-count">{containers.length}{en.ui[" parents · "]}{nodes.length}{en.ui[" items"]}</span>
    </div>
    <ul className="tree" aria-label={en.ui["Work hierarchy"]}>{roots.filter((root) => !loose.includes(root)).map((root) => render(root, 0))}</ul>
    {loose.length > 0 && <details open={search.trim() ? true : undefined} className="coverage-details"><summary>{en.ui["🧷 Items without a parent in this view ("]}{loose.length}{en.ui[")"]}</summary><ul className="tree">{loose.map((root) => render(root, 0))}</ul></details>}
  </div>;
}
