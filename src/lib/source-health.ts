import type { DashboardData, SourceStatus, SourceId } from "./types";
import { responseStatus } from "./read-cache.ts";

export function sourceFailure(error: unknown, provider: string): Pick<SourceStatus,"message" | "errorKind"> {
  const status = responseStatus(error);
  const known = error instanceof Error && ["JiraRequestError","AdoError","GitHubError"].includes(error.name);
  const message = known ? error.message : `Could not read ${provider}. Try again shortly.`;
  const errorKind: SourceStatus["errorKind"] = status === 401 ? "auth" : status === 403 ? "permission" : /certificate|issuer|self.signed/i.test(message) ? "certificate" : status === 429 ? "rate-limit" : status === 0 || status === 408 ? "network" : status !== undefined && status >= 500 ? "server" : "unknown";
  return {message,errorKind};
}
/** Connection presence and successful reads are separate facts. */
export function sourceHealth(data: DashboardData, source: SourceId) {
  const entries = data.sources?.status?.filter(entry => entry.source === source) ?? [];
  const failed = entries.filter(entry => entry.health === "error");
  const stale = entries.filter(entry => entry.health === "stale");
  const legacyError = source === "jira" ? data.sources?.jiraError : source === "ado" ? data.sources?.adoError : data.sources?.githubError;
  const noOrganizations = source === "ado" && data.mode === "live" && !!data.sources?.ado && !data.sources.adoOrgs.length;
  const unavailable = entries.length ? failed.length === entries.length : !!legacyError || noOrganizations;
  const state = unavailable ? "unavailable" : failed.length ? "partial" : stale.length ? "stale" : "ready";
  const lastRead = entries.map(entry => entry.fetchedAt).filter((at): at is string => !!at).sort()[0] ?? (state === "ready" ? data.fetchedAt : null);
  return {
    state, available: !unavailable, entries, lastRead,
    label: state === "unavailable" ? "Unavailable" : state === "partial" ? "Partial data" : state === "stale" ? "Saved view" : data.mode === "sample" ? "Sample data" : "Read successfully",
    problems: entries.filter(entry => entry.health === "error" || entry.health === "stale"),
    message: entries.filter(entry => entry.message).map(entry => entry.message).join(" · ") || legacyError || (noOrganizations ? "No readable Azure DevOps organizations are configured. Review the organization scan in Connections." : ""),
    canRetry: !noOrganizations && (!entries.length || entries.some(entry => entry.health !== "healthy" && entry.health !== "empty" && !["auth","permission"].includes(entry.errorKind ?? ""))),
  };
}
