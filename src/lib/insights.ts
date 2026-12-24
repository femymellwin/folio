import type { WorkItem } from "./types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const PRIORITY_WEIGHT: Record<string, number> = {
  Highest: 34,
  Critical: 34,
  Blocker: 34,
  High: 22,
  Major: 22,
  Medium: 10,
  Low: 4,
  Minor: 4,
  Lowest: 1,
  Trivial: 1,
  None: 2,
};

const PRIORITY_ORDER = [
  "Highest",
  "Critical",
  "Blocker",
  "High",
  "Major",
  "Medium",
  "Low",
  "Minor",
  "Lowest",
  "Trivial",
  "None",
];

const BLOCKED = /block|impediment|hold|stuck/i;
export const ATTENTION_THRESHOLD = 28;

export type Attention = {
  item: WorkItem;
  score: number;
  reasons: string[];
};

export function stampOf(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function daysFromToday(stamp: string, now = new Date()) {
  const [year, month, day] = stamp.split("-").map(Number);
  if (!year || !month || !day) return 0;
  const target = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86_400_000);
}

export function ageInDays(iso: string, now = new Date()) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 0;
  return Math.max(0, Math.floor((now.getTime() - then) / 86_400_000));
}

export function shortDate(stamp: string) {
  const [, month, day] = stamp.split("-").map(Number);
  if (!month || !day) return stamp;
  return `${MONTHS[month - 1]} ${day}`;
}

export function weekdayOf(stamp: string) {
  const [year, month, day] = stamp.split("-").map(Number);
  if (!year || !month || !day) return "";
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

export function formatAgo(iso: string, now = new Date()) {
  const delta = now.getTime() - new Date(iso).getTime();
  if (Number.isNaN(delta)) return "";
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = ageInDays(iso, now);
  if (days < 21) return `${days}d ago`;
  return shortDate(iso.slice(0, 10));
}

export function dueLabel(due: string | null, now = new Date()) {
  if (!due) return "No due date";
  const days = daysFromToday(due, now);
  if (days < 0) return days === -1 ? "Overdue 1 day" : `Overdue ${-days} days`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days <= 7) return `Due ${shortDate(due)}`;
  return shortDate(due);
}

export function openItems(issues: WorkItem[]) {
  return issues.filter((item) => item.statusCategory !== "done");
}

export function scoreItem(item: WorkItem, now = new Date()): Attention {
  if (item.statusCategory === "done") return { item, score: 0, reasons: [] };

  let score = 0;
  const reasons: string[] = [];

  if (item.due) {
    const delta = daysFromToday(item.due, now);
    if (delta < 0) {
      const late = -delta;
      score += 40 + Math.min(late, 21);
      reasons.push(late === 1 ? "Overdue 1 day" : `Overdue ${late} days`);
    } else if (delta === 0) {
      score += 30;
      reasons.push("Due today");
    } else if (delta <= 2) {
      score += 20;
      reasons.push(delta === 1 ? "Due tomorrow" : "Due in 2 days");
    } else if (delta <= 7) {
      score += 12;
      reasons.push(`Due in ${delta} days`);
    }
  }

  const blocked = BLOCKED.test(item.status) || item.labels.some((label) => BLOCKED.test(label));
  if (blocked) {
    score += 24;
    reasons.push(BLOCKED.test(item.status) ? `Status is ${item.status}` : "Flagged as blocked");
  }

  const quiet = ageInDays(item.updated, now);
  if (item.statusCategory === "indeterminate" && quiet >= 7) {
    score += quiet >= 14 ? 28 : 16;
    reasons.push(
      quiet >= 14 ? `Stalled ${quiet} days in progress` : `In progress, quiet for ${quiet} days`,
    );
  } else if (quiet >= 7) {
    score += quiet >= 14 ? 18 : 9;
    reasons.push(`No update in ${quiet} days`);
  }

  const weight = PRIORITY_WEIGHT[item.priority] ?? 6;
  score += weight;
  if (weight >= 22) reasons.push(`${item.priority} priority`);

  return { item, score, reasons: reasons.slice(0, 3) };
}

export function rankAttention(issues: WorkItem[], now = new Date()) {
  return openItems(issues)
    .map((item) => scoreItem(item, now))
    .filter((row) => row.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.item.due ?? "9999-99-99").localeCompare(b.item.due ?? "9999-99-99");
    });
}

export function narrative(issues: WorkItem[], now = new Date()) {
  const open = openItems(issues);
  if (open.length === 0) return "Nothing assigned to you is open.";

  const overdue = open.filter((item) => item.due && daysFromToday(item.due, now) < 0);
  const stalled = open.filter(
    (item) => item.statusCategory === "indeterminate" && ageInDays(item.updated, now) >= 7,
  );
  const started = open.filter((item) => item.statusCategory === "indeterminate");
  const parts: string[] = [];

  if (overdue.length === 0) {
    parts.push("Nothing assigned to you is overdue.");
  } else {
    const oldest = [...overdue].sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""))[0];
    parts.push(
      overdue.length === 1
        ? `${oldest.key} is overdue.`
        : `${overdue.length} issues are overdue. ${oldest.key} is the oldest.`,
    );
  }

  if (stalled.length > 0) {
    parts.push(
      stalled.length === 1
        ? "One started issue has been quiet for a week or more."
        : `${stalled.length} started issues have been quiet for a week or more.`,
    );
  } else if (started.length > 3) {
    parts.push(`${started.length} issues are in flight at once.`);
  } else if (started.length === 0) {
    parts.push("None of it has been started.");
  }

  return parts.join(" ");
}

export function summarize(issues: WorkItem[], shipped: WorkItem[], now = new Date()) {
  const open = openItems(issues);
  const ranked = rankAttention(open, now);
  return {
    open: open.length,
    attention: ranked.filter((row) => row.score >= ATTENTION_THRESHOLD).length,
    started: open.filter((item) => item.statusCategory === "indeterminate").length,
    dueSoon: open.filter((item) => {
      if (!item.due) return false;
      const days = daysFromToday(item.due, now);
      return days >= 0 && days <= 7;
    }).length,
    overdue: open.filter((item) => item.due && daysFromToday(item.due, now) < 0).length,
    stale: open.filter((item) => ageInDays(item.updated, now) >= 7).length,
    shipped: shipped.length,
    inSprint: open.filter((item) => item.inSprint).length,
    projects: new Set(open.map((item) => item.projectKey).filter(Boolean)).size,
    narrative: narrative(open, now),
    ranked,
  };
}

export function countBy(items: WorkItem[], key: (item: WorkItem) => string) {
  const counts = new Map<string, number>();
  for (const item of items) {
    const name = key(item) || "Unknown";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function byPriority(items: WorkItem[]) {
  return countBy(items, (item) => item.priority).sort((a, b) => {
    const ai = PRIORITY_ORDER.indexOf(a.name);
    const bi = PRIORITY_ORDER.indexOf(b.name);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });
}

export function dueHorizon(issues: WorkItem[], days = 14, now = new Date()) {
  const open = openItems(issues);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(now);
    date.setDate(now.getDate() + index);
    const stamp = stampOf(date);
    return {
      stamp,
      count: open.filter((item) => item.due === stamp).length,
      weekday: WEEKDAYS[date.getDay()],
      day: date.getDate(),
      isToday: index === 0,
    };
  });
}

export function greeting(now = new Date()) {
  const hour = now.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function firstName(displayName: string) {
  const name = displayName.trim().split(/\s+/)[0];
  return name || displayName;
}

export type QuickFilter = "all" | "overdue" | "high" | "sprint";
export type IssueSort = "attention" | "updated" | "due" | "title";

export function matchesQuickFilter(item: WorkItem, filter: QuickFilter, now: Date) {
  if (filter === "high") return /^(blocker|highest|critical|high|major)$/i.test(item.priority);
  if (filter === "sprint") return item.inSprint && item.statusCategory !== "done";
  if (filter === "overdue") return item.statusCategory !== "done" && !!item.due && daysFromToday(item.due, now) < 0;
  return true;
}

export function sortIssues(items: WorkItem[], sort: IssueSort, now: Date) {
  return [...items].sort((a, b) => {
    let order = 0;
    if (sort === "attention") order = scoreItem(b, now).score - scoreItem(a, now).score;
    if (sort === "updated") order = new Date(b.updated).getTime() - new Date(a.updated).getTime();
    if (sort === "due") order = (a.due ?? "9999").localeCompare(b.due ?? "9999");
    if (sort === "title") order = a.summary.localeCompare(b.summary);
    return order || a.key.localeCompare(b.key);
  });
}
