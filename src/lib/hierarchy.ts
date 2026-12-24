import type { WorkItem } from "./types";
import { daysFromToday } from "./insights.ts";

export type Rollup = { total: number; done: number; inProgress: number; overdue: number; points: number; pct: number };
export type TreeNode = { item: WorkItem; level: string; children: TreeNode[]; rollup: Rollup; flags: HierarchyFlag[] };
export type HierarchyFlag = { id: string; emoji: string; title: string; why: string };

export const LEVEL_EMOJI: Record<string, string> = { Initiative: "🏔️", Epic: "⚡", Feature: "🧱", Story: "📖", Task: "✅", Bug: "🐞", "Sub-task": "🧩", Issue: "📌" };

export function levelOf(item: WorkItem, depthFromLeaf: number) {
  if (/sub-?task/i.test(item.type)) return "Sub-task";
  if (/epic/i.test(item.type)) return "Epic";
  if (/initiative|theme|program|portfolio|objective/i.test(item.type)) return "Initiative";
  if (/^feature$/i.test(item.type)) return "Feature";
  if (/user story|backlog item|requirement/i.test(item.type)) return "Story";
  if (/bug|defect/i.test(item.type)) return "Bug";
  if (/task/i.test(item.type)) return "Task";
  if (/story/i.test(item.type)) return "Story";
  return depthFromLeaf >= 2 ? "Initiative" : "Issue";
}

function flagsFor(node: Omit<TreeNode, "flags">): HierarchyFlag[] {
  const flags: HierarchyFlag[] = [];
  const kids = node.children.map((child) => child.item);
  const openKids = kids.filter((kid) => kid.statusCategory !== "done");
  if (node.item.statusCategory === "done" && openKids.length) flags.push({ id: "closed-parent", emoji: "🪺", title: "Closed with open children", why: `${openKids.length} child item${openKids.length === 1 ? " is" : "s are"} still open under a closed parent.` });
  if (node.item.statusCategory !== "done" && kids.length > 0 && openKids.length === 0) flags.push({ id: "ready", emoji: "🎁", title: "Ready to close", why: "Every child is done, but this parent is still open." });
  if (/epic|initiative|feature/i.test(node.level) && node.item.statusCategory !== "done" && kids.length === 0) flags.push({ id: "empty", emoji: "🫙", title: "Empty container", why: "Open, but nothing has been broken down under it yet." });
  const parentDue = node.item.due;
  if (parentDue) {
    const late = kids.filter((kid) => kid.due && kid.statusCategory !== "done" && kid.due > parentDue);
    if (late.length) flags.push({ id: "late-child", emoji: "📏", title: "Child due after parent", why: `${late.length} child item${late.length === 1 ? " is" : "s are"} due after this parent's ${parentDue} due date.` });
  }
  if (node.item.statusCategory === "new" && kids.some((kid) => kid.statusCategory !== "new")) flags.push({ id: "parent-behind", emoji: "🐌", title: "Parent still in To Do", why: "Children are moving, but the parent's status was never advanced." });
  return flags;
}

export function buildHierarchy(items: WorkItem[], now = new Date()) {
  const byKey = new Map(items.map((item) => [item.key, item]));
  const childrenOf = new Map<string, WorkItem[]>();
  for (const item of byKey.values()) {
    if (item.parentKey && byKey.has(item.parentKey) && item.parentKey !== item.key) {
      childrenOf.set(item.parentKey, [...(childrenOf.get(item.parentKey) ?? []), item]);
    }
  }
  const seen = new Set<string>();
  const build = (item: WorkItem): TreeNode => {
    seen.add(item.key);
    const children = (childrenOf.get(item.key) ?? []).filter((child) => !seen.has(child.key)).map(build)
      .sort((a, b) => rank(a.item) - rank(b.item) || a.item.key.localeCompare(b.item.key, undefined, { numeric: true }));
    const height = children.length ? 1 + Math.max(...children.map((child) => depth(child))) : 0;
    const leaves = children.length ? children.reduce<Rollup>((sum, child) => add(sum, child.rollup), empty()) : self(item, now);
    const rollup = { ...leaves, pct: leaves.total ? Math.round((leaves.done / leaves.total) * 100) : 0 };
    const node = { item, level: levelOf(item, height), children, rollup };
    return { ...node, flags: flagsFor(node) };
  };
  const roots = [...byKey.values()].filter((item) => !item.parentKey || !byKey.has(item.parentKey)).map(build);
  // Cycles in parent links: attach anything left over as its own root.
  for (const item of byKey.values()) if (!seen.has(item.key)) roots.push(build(item));
  return roots.sort((a, b) => depth(b) - depth(a) || rank(a.item) - rank(b.item) || a.item.key.localeCompare(b.item.key, undefined, { numeric: true }));
}

function rank(item: WorkItem) { return item.statusCategory === "indeterminate" ? 0 : item.statusCategory === "new" ? 1 : 2; }
function depth(node: TreeNode): number { return node.children.length ? 1 + Math.max(...node.children.map(depth)) : 0; }
function empty(): Rollup { return { total: 0, done: 0, inProgress: 0, overdue: 0, points: 0, pct: 0 }; }
function add(a: Rollup, b: Rollup): Rollup { return { total: a.total + b.total, done: a.done + b.done, inProgress: a.inProgress + b.inProgress, overdue: a.overdue + b.overdue, points: a.points + b.points, pct: 0 }; }
function self(item: WorkItem, now: Date): Rollup {
  const done = item.statusCategory === "done";
  return { total: 1, done: done ? 1 : 0, inProgress: item.statusCategory === "indeterminate" ? 1 : 0, overdue: !done && !!item.due && daysFromToday(item.due, now) < 0 ? 1 : 0, points: item.storyPoints ?? 0, pct: done ? 100 : 0 };
}

export function flatten(nodes: TreeNode[]): TreeNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}
