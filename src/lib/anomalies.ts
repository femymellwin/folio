import type { WorkItem } from "./types";
import { ageInDays, daysFromToday } from "./insights.ts";

export type Severity = "high" | "medium" | "low";
export type AnomalyRule = { id: string; emoji: string; title: string; why: string; severity: Severity };
export type Anomaly = AnomalyRule & { issues: WorkItem[] };

const BLOCKED = /block|impediment|hold|stuck/i;
const HIGH = /^(blocker|highest|critical|high|major)$/i;

export const RULES: (AnomalyRule & { test: (item: WorkItem, now: Date, context: { hasEstimates: boolean }) => boolean })[] = [
  { id: "overdue", emoji: "🔥", title: "Overdue", severity: "high", why: "Past its due date and still open.",
    test: (item, now) => item.statusCategory !== "done" && !!item.due && daysFromToday(item.due, now) < 0 },
  { id: "blocked", emoji: "🚧", title: "Blocked", severity: "high", why: "Status or labels say it is blocked or on hold.",
    test: (item) => item.statusCategory !== "done" && (BLOCKED.test(item.status) || item.labels.some((label) => BLOCKED.test(label))) },
  { id: "urgent-idle", emoji: "⏰", title: "Urgent but not started", severity: "high", why: "High priority, still in To Do after a week or more.",
    test: (item, now) => item.statusCategory === "new" && HIGH.test(item.priority) && ageInDays(item.created, now) >= 7 },
  { id: "stalled", emoji: "🐢", title: "Stalled in progress", severity: "medium", why: "Marked in progress but untouched for 14+ days.",
    test: (item, now) => item.statusCategory === "indeterminate" && ageInDays(item.updated, now) >= 14 },
  { id: "ghost", emoji: "👻", title: "In progress, nobody assigned", severity: "medium", why: "Work is underway but no one owns it.",
    test: (item) => item.statusCategory === "indeterminate" && !item.assignee },
  { id: "over-budget", emoji: "💸", title: "Over time budget", severity: "medium", why: "Logged time is more than 20% over the original estimate.",
    test: (item) => !!item.estimateSeconds && item.estimateSeconds > 0 && (item.spentSeconds ?? 0) > item.estimateSeconds * 1.2 },
  { id: "forgotten", emoji: "🧟", title: "Forgotten", severity: "low", why: "Open, but nobody has updated it in 60+ days.",
    test: (item, now) => item.statusCategory !== "done" && ageInDays(item.updated, now) >= 60 },
  { id: "no-estimate", emoji: "❓", title: "In sprint without an estimate", severity: "low", why: "Sprint work with no story points or time estimate.",
    test: (item, _now, context) => context.hasEstimates && item.inSprint && item.statusCategory !== "done" && item.storyPoints == null && !item.estimateSeconds && !item.remainingSeconds },
  { id: "done-unresolved", emoji: "🧹", title: "Done but no resolution", severity: "low", why: "In a done status without a resolution, so Jira filters still count it as open.",
    test: (item) => item.statusCategory === "done" && !item.resolution },
  { id: "resolved-open", emoji: "🧹", title: "Resolved but not done", severity: "low", why: "Has a resolution while its status is still open, so it hides from 'unresolved' filters.",
    test: (item) => item.statusCategory !== "done" && !!item.resolution },
];

const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

export function detectAnomalies(issues: WorkItem[], now = new Date()): Anomaly[] {
  // Only judge missing estimates where the data source actually carries estimate fields.
  const hasEstimates = issues.some((item) => item.storyPoints != null || item.estimateSeconds != null);
  return RULES.map(({ test, ...rule }) => ({ ...rule, issues: issues.filter((item) => test(item, now, { hasEstimates })) }))
    .filter((anomaly) => anomaly.issues.length > 0)
    .sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || b.issues.length - a.issues.length);
}

export function issueFlags(item: WorkItem, now = new Date()): AnomalyRule[] {
  return RULES.filter((rule) => rule.test(item, now, { hasEstimates: item.storyPoints !== undefined || item.estimateSeconds !== undefined }))
    .map(({ id, emoji, title, why, severity }) => ({ id, emoji, title, why, severity }));
}

export type PersonLoad = { name: string; open: number; inProgress: number; overdue: number; done: number; overloaded: boolean };
export function peopleLoad(issues: WorkItem[], now = new Date()): PersonLoad[] {
  const map = new Map<string, PersonLoad>();
  for (const item of issues) {
    const name = item.assignee ?? "Unassigned";
    const row = map.get(name) ?? { name, open: 0, inProgress: 0, overdue: 0, done: 0, overloaded: false };
    if (item.statusCategory === "done") row.done++;
    else {
      row.open++;
      if (item.statusCategory === "indeterminate") row.inProgress++;
      if (item.due && daysFromToday(item.due, now) < 0) row.overdue++;
    }
    map.set(name, row);
  }
  const rows = [...map.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
  const people = rows.filter((row) => row.name !== "Unassigned" && row.open > 0);
  const average = people.length ? people.reduce((sum, row) => sum + row.open, 0) / people.length : 0;
  // Overloaded: clearly above the team's average, with enough people to compare.
  for (const row of rows) row.overloaded = people.length >= 3 && row.name !== "Unassigned" && row.open >= 4 && row.open >= average * 1.6;
  return rows;
}

export const AGE_BUCKETS = [
  { label: "< 1 week", emoji: "🌱", max: 7 },
  { label: "1–4 weeks", emoji: "🌿", max: 28 },
  { label: "1–3 months", emoji: "🍂", max: 90 },
  { label: "3+ months", emoji: "🪵", max: Infinity },
] as const;
export function ageBuckets(issues: WorkItem[], now = new Date()) {
  const open = issues.filter((item) => item.statusCategory !== "done");
  return AGE_BUCKETS.map((bucket, index) => ({
    ...bucket,
    count: open.filter((item) => { const age = ageInDays(item.created, now); return age < bucket.max && (index === 0 || age >= AGE_BUCKETS[index - 1].max); }).length,
  }));
}
