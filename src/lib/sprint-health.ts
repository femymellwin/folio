import type { WorkItem } from "./types";
import { ageInDays } from "./insights.ts";
import {isBlockedWork} from "./work-presentation.ts";
import {uniqueScrumItems} from "./scrum-review.ts";

export type SprintInput = {
  start: string | null; finish: string | null; items: WorkItem[]; workingDays: string[];
  teamDaysOff: { start: string; end: string }[]; capacity: { name: string; perDay: number; daysOff: number }[] | null;
  previousOpen: WorkItem[];
};

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const STORY = /story|backlog item|requirement|bug|feature/i;
const TASK = /task/i;

function workingDayList(start: string, finish: string, workingDays: string[], off: { start: string; end: string }[]) {
  const days: string[] = [];
  const offDays = new Set<string>();
  for (const range of off) {
    for (let at = Date.parse(range.start.slice(0, 10)); Number.isFinite(at) && at <= Date.parse(range.end.slice(0, 10)); at += 86_400_000) offDays.add(new Date(at).toISOString().slice(0, 10));
  }
  const working = new Set(workingDays.map((day) => day.toLowerCase()));
  for (let at = Date.parse(start.slice(0, 10)); at <= Date.parse(finish.slice(0, 10)); at += 86_400_000) {
    const date = new Date(at);
    const stamp = date.toISOString().slice(0, 10);
    if (working.has(WEEKDAYS[date.getUTCDay()]) && !offDays.has(stamp)) days.push(stamp);
  }
  return days;
}

export function sprintHealth(input: SprintInput, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const days = input.start && input.finish ? workingDayList(input.start, input.finish, input.workingDays, input.teamDaysOff) : [];
  const elapsed = days.filter((day) => day < today).length;
  const remainingDays = days.length - elapsed;
  const timePct = days.length ? Math.round((elapsed / days.length) * 100) : 0;

  const items = uniqueScrumItems(input.items);
  // Progress is judged on backlog-level items (stories, bugs); tasks are the hours underneath.
  const stories = items.filter((item) => STORY.test(item.type) || !TASK.test(item.type));
  const scored = stories.length ? stories : items;
  const done = scored.filter((item) => item.statusCategory === "done");
  const doing = scored.filter((item) => item.statusCategory === "indeterminate");
  const pointsTotal = scored.reduce((sum, item) => sum + (item.storyPoints ?? 0), 0);
  const pointsDone = done.reduce((sum, item) => sum + (item.storyPoints ?? 0), 0);
  const workPct = pointsTotal > 0 ? Math.round((pointsDone / pointsTotal) * 100) : scored.length ? Math.round((done.length / scored.length) * 100) : 0;
  const remainingHours = items.filter((item) => item.statusCategory !== "done").reduce((sum, item) => sum + (item.remainingSeconds ?? 0), 0) / 3600;

  const gap = workPct - timePct;
  const verdict = !days.length ? { emoji: "🗓️", label: "No sprint dates set", tone: "steady" }
    : today > input.finish!.slice(0, 10) ? (workPct >= 100 ? { emoji: "🏁", label: "Sprint finished, everything done", tone: "good" } : { emoji: "🏁", label: "Sprint ended with work left", tone: "bad" })
    : gap >= -10 ? { emoji: "🌤️", label: gap > 10 ? "Ahead of schedule" : "On track", tone: "good" }
    : gap >= -25 ? { emoji: "⛅", label: "Slightly behind", tone: "warn" }
    : { emoji: "🌧️", label: "At risk", tone: "bad" };

  const open = items.filter((item) => item.statusCategory !== "done");
  const people = new Map<string, { name: string; remaining: number; open: number; capacityLeft: number | null }>();
  for (const item of open) {
    const name = item.assignee ?? "Unassigned";
    const row = people.get(name) ?? { name, remaining: 0, open: 0, capacityLeft: null };
    row.open++; row.remaining += (item.remainingSeconds ?? 0) / 3600;
    people.set(name, row);
  }
  for (const member of input.capacity ?? []) {
    const row = people.get(member.name) ?? { name: member.name, remaining: 0, open: 0, capacityLeft: null };
    // Personal days off are spread evenly over the sprint (the API does not say which remain).
    const personalLeft = days.length ? member.daysOff * (remainingDays / days.length) : 0;
    row.capacityLeft = days.length?Math.max(0, member.perDay * Math.max(0, remainingDays - personalLeft)):null;
    people.set(member.name, row);
  }
  const load = [...people.values()].map((row) => ({ ...row, overloaded: row.capacityLeft != null && row.remaining > row.capacityLeft * 1.1 && row.remaining > 0 }))
    .sort((a, b) => b.remaining - a.remaining || b.open - a.open);
  const capacityLeft = load.reduce((sum, row) => sum + (row.capacityLeft ?? 0), 0);

  const startStamp = input.start?.slice(0, 10) ?? "";
  const signals = [
    { id: "added", emoji: "➕", title: "Created after the sprint started", why: "These tickets were created after the sprint start date. Created dates do not establish when tickets joined the sprint.", items: startStamp ? items.filter((item) => item.created.slice(0, 10) > startStamp) : [] },
    { id: "carry", emoji: "🧳", title: "Still open in the previous sprint", why: "Unfinished work left behind in the last sprint that may need to move here.", items: input.previousOpen },
    { id: "blocked", emoji: "🚧", title: "Blocked", why: "Tagged or marked as blocked, on hold, stuck, or an impediment.", items: open.filter(isBlockedWork) },
    { id: "unassigned", emoji: "👻", title: "Nobody owns it", why: "Open sprint work with no assignee.", items: open.filter((item) => !item.assignee) },
    { id: "no-estimate", emoji: "❓", title: "Not estimated", why: "Stories without points, or tasks without hours.", items: open.filter((item) => TASK.test(item.type) ? item.remainingSeconds == null && item.estimateSeconds == null : item.storyPoints == null) },
    { id: "stuck", emoji: "🐢", title: "In progress but quiet", why: "Started, but untouched for 3+ days during the sprint.", items: open.filter((item) => item.statusCategory === "indeterminate" && ageInDays(item.updated, now) >= 3) },
    { id: "not-started", emoji: "⏳", title: "Not started yet", why: "Still in To Do with half the sprint gone.", items: timePct >= 50 ? scored.filter((item) => item.statusCategory === "new") : [] },
  ].filter((signal) => signal.items.length > 0);

  return {
    days: days.length, elapsed, remainingDays, timePct, workPct, verdict,
    counts: { total: scored.length, done: done.length, doing: doing.length, todo: scored.length - done.length - doing.length, tasks: items.length - scored.length },
    points: { total: pointsTotal, done: pointsDone }, remainingHours, capacityLeft, load, signals,
  };
}
