import type { WorkItem } from "./types";
import { hasFieldValue } from "./field-values.ts";
import type { StoredIssueFields } from "./expanded-data";
import { FIELDS, plainText } from "./jira.ts";
import { SyncStore, type ResourceKind, type ResourceState } from "./sync-store.ts";

export type PageReceipt = { cursor: string; next: string | null; returned: number; keys: string[]; terminal: boolean; total: number | null; capturedAt: string; startAt: number | null };
export function verifyIssuePages(pages: PageReceipt[], storedKeys: string[]) {
  const byCursor = new Map(pages.map((page) => [page.cursor, page]));
  const seen = new Set<string>(), collected: string[] = [], errors: string[] = [];
  let cursor = "";
  let terminal = false;
  while (true) {
    if (seen.has(cursor)) { errors.push("Repeated cursor in issue-page chain."); break; }
    const page = byCursor.get(cursor);
    if (!page) { errors.push("Missing issue-page receipt."); break; }
    seen.add(cursor); collected.push(...page.keys);
    if (page.returned !== page.keys.length) errors.push("Page size does not match recorded issue keys.");
    if (page.startAt !== null && page.startAt !== Number(cursor || 0)) errors.push("Jira returned an unexpected page offset.");
    if (!page.next) { terminal = page.terminal; if (!terminal) errors.push("Last page does not prove completion."); break; }
    cursor = page.next;
  }
  if (seen.size !== pages.length) errors.push("Some stored pages are disconnected from the cursor chain.");
  const unique = new Set(collected), stored = new Set(storedKeys);
  const missingFromStore = [...unique].filter((key) => !stored.has(key));
  const notInReceipts = [...stored].filter((key) => !unique.has(key));
  if (missingFromStore.length || notInReceipts.length) errors.push("Stored issues differ from the page receipts.");
  const duplicates = collected.length - unique.size;
  if (duplicates) errors.push("Issue keys repeated across pages; the dataset may have changed during collection.");
  const totals = [...new Set(pages.map((page) => page.total).filter((value): value is number => value !== null))];
  if (totals.length === 1 && totals[0] !== unique.size) errors.push("Reported Jira total differs from collected unique issue count.");
  return { verified: errors.length === 0 && terminal, pages: pages.length, fetchedRecords: collected.length, uniqueIssues: unique.size, storedIssues: stored.size, terminal, duplicates, reportedTotals: totals, missingFromStore, notInReceipts, errors };
}
export function compareKeys(synced: string[], live: string[]) {
  const a = new Set(synced), b = new Set(live);
  return { synced: a.size, live: b.size, sameKeys: a.size === b.size && [...a].every((key) => b.has(key)), liveOnly: [...b].filter((key) => !a.has(key)), syncedOnly: [...a].filter((key) => !b.has(key)) };
}
type ResourcePage = { issue: string; cursor: string; next: string | null; returned: number; total: number | null; startAt: number | null; ids: (string | number | null)[]; error: string; complete: boolean; expanded: boolean };
export function auditLocal(store: SyncStore, scope: string) {
  const state = store.state(scope);
  if (!state?.published) throw new Error("There is no published sync to audit.");
  const generation = state.published;
  const issues = store.all<WorkItem>(scope, generation, "issue");
  const pagination = verifyIssuePages(store.all<PageReceipt>(scope, generation, "issue-page"), issues.map((issue) => issue.key));
  const resources = (["history", "comments", "worklogs"] as const).map((kind: ResourceKind) => {
    const pages = store.all<ResourcePage>(scope, generation, kind + "-page");
    const resourcePages = new Map<string, ResourcePage[]>();
    pages.forEach((page) => { const list = resourcePages.get(page.issue) ?? []; list.push(page); resourcePages.set(page.issue, list); });
    const gaps: { key: string; reason: string; expected: number | null; stored: number }[] = [];
    let complete = 0, entries = 0, expectedTotal = 0, knownTotals = 0;
    for (const issue of issues) {
      const progress = store.get<ResourceState>(scope, generation, kind + "-state", issue.key);
      const count = store.resourceCount(scope, generation, kind, issue.key); entries += count;
      if (progress?.total != null) { expectedTotal += progress.total; knownTotals++; }
      const chain = resourcePages.get(issue.key) ?? [];
      const byCursor = new Map(chain.map((page) => [page.cursor, page]));
      const seen = new Set<string>(), ids: string[] = [];
      let cursor = "", reason = "";
      while (true) {
        if (seen.has(cursor)) { reason = "Repeated resource cursor."; break; }
        const page = byCursor.get(cursor);
        if (!page) { reason = "Missing resource page receipt."; break; }
        seen.add(cursor); ids.push(...page.ids.filter((id): id is string | number => id !== null).map(String));
        if (page.ids.some((id) => id === null)) reason = "Missing entry IDs prevent identity verification.";
        if (page.startAt !== null && page.startAt !== Number(cursor || 0)) reason = "Jira returned an unexpected resource offset.";
        if (!page.next) break;
        cursor = page.next;
      }
      if (seen.size !== chain.length) reason ||= "Disconnected resource pages.";
      if (new Set(ids).size !== ids.length) reason ||= "Duplicate entry IDs across resource pages.";
      if (new Set(ids).size !== count) reason ||= "Stored entries differ from page receipt IDs.";
      if (!progress?.complete) reason ||= progress?.error || "Completeness was not established.";
      if (progress?.total != null && count !== progress.total) reason ||= "Stored count differs from Jira's reported total.";
      if (reason) gaps.push({ key: issue.key, reason, expected: progress?.total ?? null, stored: count });
      else complete++;
    }
    return { kind, issues: issues.length, completeIssues: complete, storedEntries: entries, reportedEntries: expectedTotal, issuesWithKnownTotals: knownTotals, pages: pages.length, gaps };
  });
  const worklogSeconds = new Map<string, number>();
  for (const row of store.all<{ issue: string; entry: { timeSpentSeconds?: number } }>(scope, generation, "worklogs")) {
    worklogSeconds.set(row.issue, (worklogSeconds.get(row.issue) ?? 0) + (row.entry.timeSpentSeconds ?? 0));
  }
  const checkedTime = issues.filter((issue) => issue.spentSeconds != null);
  const timeReconciliation = {
    checkedIssues: checkedTime.length,
    mismatches: checkedTime.filter((issue) => issue.spentSeconds !== (worklogSeconds.get(issue.key) ?? 0)).map((issue) => ({ key: issue.key, issueSeconds: issue.spentSeconds, visibleWorklogSeconds: worklogSeconds.get(issue.key) ?? 0 })),
    caveat: "A mismatch can reflect restricted worklogs or changes during collection; matching visible endpoint counts does not establish access to hidden records.",
  };
  const catalog = store.get<{ id: string; name: string; custom?: boolean; schema?: { custom?: string } }[]>(scope, generation, "audit-metadata", "fields") ?? [];
  const points = catalog.find((field) => /story.?points/i.test(field.schema?.custom ?? "") || /^(story points|story point estimate)$/i.test(field.name));
  const epic = catalog.find((field) => field.schema?.custom?.endsWith(":gh-epic-link"));
  const storedFields = store.all<StoredIssueFields>(scope, generation, "issue-fields");
  const allFieldsRequested = storedFields.length === issues.length && storedFields.every((item) => item.requestedAll);
  const returnedIds = new Set(storedFields.flatMap((item) => Object.keys(item.fields)));
  const populatedIds = new Set(storedFields.flatMap((item) => Object.entries(item.fields).filter(([, value]) => hasFieldValue(value)).map(([key]) => key)));
  const requested = new Set(allFieldsRequested ? [...catalog.map((field) => field.id), ...returnedIds] : [...FIELDS.split(","), points?.id, epic?.id].filter(Boolean));
  const descriptionMismatches = issues.filter((issue) => {
    const raw = store.get<StoredIssueFields>(scope, generation, "issue-fields", issue.key);
    return raw && issue.description !== plainText(raw.fields.description, Infinity);
  }).map((issue) => issue.key);
  const configuration = store.db.prepare("SELECT kind,key,body FROM objects WHERE scope=? AND generation=? AND kind IN ('project-detail','project-releases','project-components','board-detail','board-configuration','board-quickfilters','board-sprints','board-filter')").all(scope, generation);
  const configGaps = configuration.filter((row) => !JSON.parse(String(row.body)).available).map((row) => ({ kind: row.kind, key: row.key, status: JSON.parse(String(row.body)).status }));
  return {
    generation, startedAt: state.startedAt, completedAt: state.completedAt, pagination, resources, timeReconciliation,
    fields: {
      catalogCount: catalog.length, requestedFieldIds: [...requested], allFieldsRequested,
      returnedDefinitionCount: catalog.filter((field) => returnedIds.has(field.id)).length,
      topLevelFieldIds: issues.length ? ["issuekey"] : [],
      definitionsNotReturned: catalog.filter((field) => !returnedIds.has(field.id)).map(({ id, name }) => ({ id, name })),
      customDefinitions: catalog.filter((field) => field.custom || field.id.startsWith("customfield_")).length,
      populatedCustomDefinitions: catalog.filter((field) => (field.custom || field.id.startsWith("customfield_")) && populatedIds.has(field.id)).length,
      fullDescriptions: issues.filter((issue) => issue.descriptionComplete).length,
      rawDescriptionsLongerThan180: storedFields.filter((item) => typeof item.fields.description === "string" && item.fields.description.length > 180).length,
      descriptionsLongerThan180: issues.filter((issue) => issue.description.length > 180).length,
      descriptionMismatches,
      attachments: storedFields.reduce((sum, item) => sum + (Array.isArray(item.fields.attachment) ? item.fields.attachment.length : 0), 0),
      configuration: { captured: configuration.length, gaps: configGaps },
      collectedSeparately: catalog.filter((field) => ["comment", "worklog"].includes(field.id)).map(({ id, name }) => ({ id, name })),
      notCollected: catalog.filter((field) => !requested.has(field.id) && !["comment", "worklog"].includes(field.id)).map(({ id, name, custom }) => ({ id, name, custom: !!custom })),
      limitations: [...(allFieldsRequested ? ["All returned issue field values and original description representations are preserved."] : ["Sync descriptions are excerpts capped at 180 characters, rather than full descriptions.", "Only the fixed issue fields plus discovered story-point and legacy epic-link fields are stored in the issue sync."]), "Field catalog visibility does not establish that every field has a value or is visible on every issue.", "Some normalized fields use fallbacks, so null or missing values cannot by themselves prove access denial."],
    },
  };
}
