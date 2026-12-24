import https from "node:https";
import { jiraAgent } from "./jira-tls.ts";
import type { IssueComment, IssueDetail, IssueFile, IssueLink, LiveSession, StatusCategory, WorkItem } from "./types";

export const FIELDS = [
  "summary",
  "status",
  "priority",
  "issuetype",
  "project",
  "assignee",
  "reporter",
  "updated",
  "created",
  "duedate",
  "resolutiondate",
  "resolution",
  "labels",
  "components",
  "fixVersions",
  "parent",
  "description",
  "timeoriginalestimate",
  "timeestimate",
  "timespent",
].join(",");

const DETAIL_FIELDS = [
  FIELDS,
  "creator",
  "environment",
  "issuelinks",
  "subtasks",
  "attachment",
  "watches",
  "votes",
].join(",");

const OPEN_JQL = "assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC";
const SHIPPED_JQL = "assignee = currentUser() AND resolved >= -14d ORDER BY resolved DESC";
const WAITING_JQL =
  "reporter = currentUser() AND resolution = Unresolved AND assignee != currentUser() ORDER BY updated DESC";
const WATCHING_JQL = "watcher = currentUser() AND resolution = Unresolved ORDER BY updated DESC";
const SPRINT_JQL =
  "assignee = currentUser() AND resolution = Unresolved AND sprint in openSprints()";

export class JiraRequestError extends Error {
  status: number;
  retryAfterMs?: number;

  constructor(status: number, message: string, retryAfterMs?: number) {
    super(message);
    this.name = "JiraRequestError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

type JiraUser = { displayName?: string } | null;

type JiraIssue = {
  id?: string;
  key?: string;
  fields?: {
    timeoriginalestimate?: number | null;
    timeestimate?: number | null;
    timespent?: number | null;
    [key: string]: unknown;
    summary?: string;
    description?: unknown;
    environment?: unknown;
    status?: { name?: string; statusCategory?: { key?: string } };
    priority?: { name?: string } | null;
    issuetype?: { name?: string };
    project?: { key?: string; name?: string };
    assignee?: JiraUser;
    reporter?: JiraUser;
    creator?: JiraUser;
    labels?: string[];
    components?: { name?: string }[];
    fixVersions?: { name?: string }[];
    resolution?: { name?: string } | null;
    created?: string;
    updated?: string;
    duedate?: string | null;
    resolutiondate?: string | null;
    parent?: { key?: string } | null;
    watches?: { watchCount?: number } | null;
    votes?: { votes?: number } | null;
    issuelinks?: {
      type?: { inward?: string; outward?: string };
      inwardIssue?: { key?: string; fields?: { summary?: string; status?: { name?: string } } };
      outwardIssue?: { key?: string; fields?: { summary?: string; status?: { name?: string } } };
    }[];
    subtasks?: { key?: string; fields?: { summary?: string; status?: { name?: string } } }[];
    attachment?: { id?: string; filename?: string; size?: number; mimeType?: string; created?: string; author?: JiraUser }[];
  };
};

type RawComment = {
  id?: string;
  created?: string;
  body?: unknown;
  author?: { displayName?: string } | null;
};

type SearchResult = {
  issues: JiraIssue[];
  total: number | null;
};

type SearchResponse = {
  issues?: JiraIssue[];
  total?: number;
  isLast?: boolean;
  nextPageToken?: string | null;
};

type JiraProduct = "cloud" | "server";

type JiraClient = {
  product: JiraProduct;
  authorization: string;
  user: Myself;
};

type Myself = {
  displayName?: string;
  accountId?: string;
};

export function normalizeSite(input: string) {
  let value = input.trim();
  if (!value) throw new Error("Enter your Jira site URL.");
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("That site URL is not valid.");
  }
  if (url.protocol !== "https:") throw new Error("Use an https site URL.");
  if (isBlockedHost(url.hostname)) throw new Error("That host cannot be used from Folio.");
  return url.origin;
}

export function parseCredentials(input: { site?: unknown; email?: unknown; token?: unknown }): LiveSession {
  if (typeof input.site !== "string" || typeof input.email !== "string" || typeof input.token !== "string") {
    throw new Error("Enter your site, email, and API token.");
  }
  const email = input.email.trim().toLowerCase();
  const token = input.token.trim();
  if (!input.site.trim() || !email || !token) {
    throw new Error("Enter your site, email, and API token.");
  }
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter the email on your Atlassian account.");
  }
  if (token.length < 10 || token.length > 2000) throw new Error("That API token does not look complete.");
  return { mode: "live", site: normalizeSite(input.site), email, token };
}

export function mapIssue(raw: JiraIssue, sprintKeys: Set<string>): WorkItem {
  const fields = raw.fields ?? {};
  const category = fields.status?.statusCategory?.key;
  const statusCategory: StatusCategory =
    category === "new" || category === "indeterminate" || category === "done" ? category : "undefined";
  const created = fields.created ?? new Date(0).toISOString();
  return {
    id: raw.id ?? raw.key ?? "unknown",
    key: raw.key ?? "UNKNOWN",
    summary: fields.summary?.trim() || "Untitled",
    status: fields.status?.name ?? "Unknown",
    statusCategory,
    priority: fields.priority?.name ?? "None",
    type: fields.issuetype?.name ?? "Issue",
    projectKey: fields.project?.key ?? "",
    projectName: fields.project?.name ?? fields.project?.key ?? "Project",
    assignee: fields.assignee?.displayName ?? null,
    reporter: fields.reporter?.displayName ?? null,
    labels: Array.isArray(fields.labels) ? fields.labels.filter((label) => typeof label === "string") : [],
    created,
    updated: fields.updated ?? created,
    due: fields.duedate ?? null,
    resolved: fields.resolutiondate ?? null,
    inSprint: raw.key ? sprintKeys.has(raw.key) : false,
    parentKey: fields.parent?.key ?? null,
    description: excerpt(plainText(fields.description, 600), 180),
    components: names(fields.components),
    versions: names(fields.fixVersions),
    resolution: fields.resolution?.name ?? null,
    estimateSeconds: fields.timeoriginalestimate ?? null,
    remainingSeconds: fields.timeestimate ?? null,
    spentSeconds: fields.timespent ?? null,
  };
}

export function mapDetail(raw: JiraIssue, thread: { comments?: RawComment[]; total?: number } = {}): IssueDetail {
  const item = mapIssue(raw, new Set());
  const fields = raw.fields ?? {};
  const comments = (thread.comments ?? []).map(mapComment).filter((comment) => comment.body || comment.author);
  const ordered = [...comments].sort((a, b) => Date.parse(a.created) - Date.parse(b.created));
  return {
    ...item,
    description: plainText(fields.description, Infinity),
    descriptionComplete: true,
    creator: personName(fields.creator),
    environment: plainText(fields.environment, 4_000),
    watches: typeof fields.watches?.watchCount === "number" ? fields.watches.watchCount : null,
    votes: typeof fields.votes?.votes === "number" ? fields.votes.votes : null,
    commentTotal: typeof thread.total === "number" ? thread.total : ordered.length,
    comments: ordered.slice(-20),
    links: mapLinks(fields.issuelinks),
    subtasks: (fields.subtasks ?? [])
      .filter((task) => task.key)
      .slice(0, 30)
      .map((task) => ({
        key: task.key ?? "",
        summary: task.fields?.summary?.trim() || "Untitled",
        status: task.fields?.status?.name ?? "",
      })),
    attachments: mapFiles(fields.attachment),
  };
}

export async function loadIssue(auth: LiveSession, key: string) {
  if (!/^[A-Z][A-Z0-9_]{0,30}-\d{1,12}$/.test(key)) {
    throw new JiraRequestError(400, "That issue key is not valid.");
  }
  const client = await openClient(auth);
  const api = client.product === "cloud" ? "3" : "2";
  const raw = await jiraFetch<JiraIssue>(
    auth.site,
    `/rest/api/${api}/issue/${encodeURIComponent(key)}?fields=${DETAIL_FIELDS}`,
    client.authorization,
  );
  const thread = await loadComments(client, auth.site, key, api);
  return mapDetail(raw, thread);
}

export async function loadLiveWork(auth: LiveSession,includeClosed=false) {
  const client = await openClient(auth);
  const [open, shipped, waiting, watching, sprint] = await Promise.all([
    searchIssues(client, auth.site, OPEN_JQL, 200),
    includeClosed?searchIssues(client, auth.site, SHIPPED_JQL, 40):Promise.resolve({issues:[],total:0}),
    searchIssues(client, auth.site, WAITING_JQL, 40).catch(emptySearch),
    searchIssues(client, auth.site, WATCHING_JQL, 40).catch(emptySearch),
    sprintKeys(client, auth.site),
  ]);

  return {
    user: {
      displayName: client.user.displayName?.trim() || auth.email.split("@")[0],
      accountId: client.user.accountId ?? null,
    },
    issues: open.issues.map((issue) => mapIssue(issue, sprint)),
    waiting: waiting.issues.map((issue) => mapIssue(issue, new Set())),
    watching: watching.issues.map((issue) => mapIssue(issue, new Set())),
    shipped: shipped.issues.map((issue) => mapIssue(issue, new Set())),
    library: [...new Map([...open.issues,...waiting.issues,...watching.issues,...shipped.issues].map(issue=>[issue.key,mapIssue(issue,sprint)])).values()],
    libraryTotal: new Set([...open.issues,...waiting.issues,...watching.issues,...shipped.issues].map(issue=>issue.key)).size,
  };
}

function emptySearch(error: unknown): SearchResult {
  if (error instanceof JiraRequestError && (error.status === 401 || error.status === 403 || error.status >= 500 || error.status === 0)) {
    throw error;
  }
  return { issues: [], total: 0 };
}

export async function openClient(auth: LiveSession): Promise<JiraClient> {
  const token = auth.token.replace(/^Bearer\s+/i, "");
  const bearer = `Bearer ${token}`;
  const basic = `Basic ${Buffer.from(`${auth.email}:${token}`).toString("base64")}`;
  const cloudHost = new URL(auth.site).hostname.endsWith(".atlassian.net");
  // Atlassian sign-in: the site is api.atlassian.com/ex/jira/<cloudId> and only Bearer works.
  if (new URL(auth.site).hostname === "api.atlassian.com") return authorizedClient(auth.site, "cloud", bearer);

  if (cloudHost) return authorizedClient(auth.site, "cloud", basic);

  const serverBearer = await readMyself(auth.site, "server", bearer);
  if (serverBearer.ok) return serverBearer.client;
  const serverBasic = await readMyself(auth.site, "server", basic);
  if (serverBasic.ok) return serverBasic.client;
  if (serverBearer.status === 404 && serverBasic.status === 404) return authorizedClient(auth.site, "cloud", basic);
  throw new JiraRequestError(401, rejectedMessage("server"));
}

async function authorizedClient(site: string, product: JiraProduct, authorization: string): Promise<JiraClient> {
  const result = await readMyself(site, product, authorization);
  if (result.ok) return result.client;
  throw new JiraRequestError(result.status || 401, rejectedMessage(product));
}

async function readMyself(site: string, product: JiraProduct, authorization: string) {
  const path = product === "cloud" ? "/rest/api/3/myself" : "/rest/api/2/myself";
  const response = await callJira(site, path, authorization);
  if (response.status === 200) {
    try {
      return { ok: true as const, status: 200, client: { product, authorization, user: JSON.parse(response.body) as Myself } };
    } catch {
      throw new JiraRequestError(200, "Jira returned a response Folio could not read.");
    }
  }
  if (response.status === 404) return { ok: false as const, status: 404 };
  if (response.status === 401 || response.status === 403 || (response.status >= 300 && response.status < 400)) {
    return { ok: false as const, status: response.status };
  }
  throw new JiraRequestError(response.status, publicJiraMessage(response.status, response.body), response.retryAfterMs);
}

async function sprintKeys(client: JiraClient, site: string) {
  try {
    const found = await searchIssues(client, site, SPRINT_JQL, 100);
    return new Set(found.issues.map((issue) => issue.key).filter((key): key is string => Boolean(key)));
  } catch (error) {
    if (error instanceof JiraRequestError && (error.status === 401 || error.status === 403)) throw error;
    return new Set<string>();
  }
}

async function searchIssues(client: JiraClient, site: string, jql: string, cap: number) {
  return client.product === "cloud" ? searchCloud(client, site, jql, cap) : searchServer(client, site, jql, cap);
}

async function searchCloud(client: JiraClient, site: string, jql: string, cap: number): Promise<SearchResult> {
  const issues: JiraIssue[] = [];
  let pageToken: string | undefined;
  let total: number | null = null;
  for (let page = 0; page < 6 && issues.length < cap; page += 1) {
    const params = new URLSearchParams({
      jql,
      maxResults: String(Math.min(50, cap - issues.length)),
      fields: FIELDS,
    });
    if (pageToken) params.set("nextPageToken", pageToken);
    const data = await jiraFetch<SearchResponse>(site, `/rest/api/3/search/jql?${params.toString()}`, client.authorization);
    if (typeof data.total === "number") total = data.total;
    const batch = data.issues ?? [];
    issues.push(...batch);
    if (data.isLast || !data.nextPageToken || batch.length === 0) break;
    if (data.nextPageToken === pageToken) break;
    pageToken = data.nextPageToken;
  }
  return { issues, total };
}

async function searchServer(client: JiraClient, site: string, jql: string, cap: number): Promise<SearchResult> {
  const issues: JiraIssue[] = [];
  let total: number | null = null;
  let startAt = 0;
  while (issues.length < cap) {
    const params = new URLSearchParams({
      jql,
      startAt: String(startAt),
      maxResults: String(Math.min(50, cap - issues.length)),
      fields: FIELDS,
    });
    const data = await jiraFetch<SearchResponse>(site, `/rest/api/2/search?${params.toString()}`, client.authorization);
    if (typeof data.total === "number") total = data.total;
    const batch = data.issues ?? [];
    issues.push(...batch);
    startAt += batch.length;
    if (batch.length === 0 || (typeof data.total === "number" && startAt >= data.total)) break;
  }
  return { issues, total };
}

export async function jiraFetch<T>(site: string, path: string, authorization: string): Promise<T> {
  const response = await callJira(site, path, authorization);
  if (response.status < 200 || response.status >= 300) {
    throw new JiraRequestError(response.status, publicJiraMessage(response.status, response.body), response.retryAfterMs);
  }
  try {
    return JSON.parse(response.body) as T;
  } catch {
    throw new JiraRequestError(response.status, "Jira returned a response Folio could not read.");
  }
}

async function callJira(site: string, path: string, authorization: string) {
  try {
    return await jiraRequest(`${site}${path}`, {
      Accept: "application/json",
      Authorization: authorization,
    });
  } catch (error) {
    if (error instanceof JiraRequestError) throw error;
    if (tlsErrorCode(error)?.startsWith("UNABLE_TO_VERIFY")) {
      throw new JiraRequestError(0, "Jira's certificate could not be verified, so Folio stopped before sending your token.");
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new JiraRequestError(0, "Jira took too long to answer.");
    }
    throw new JiraRequestError(0, "Could not reach that Jira site. Check the URL and your connection.");
  }
}

function rejectedMessage(product: JiraProduct) {
  if (product === "server") {
    return "Jira rejected that token. On a company server, create a personal access token in your Jira profile. A Cloud API token from id.atlassian.com only works on atlassian.net sites.";
  }
  return "Jira rejected that email or API token.";
}

async function loadComments(client: JiraClient, site: string, key: string, api: string) {
  const base = `/rest/api/${api}/issue/${encodeURIComponent(key)}/comment`;
  const ordered = await readComments(site, `${base}?maxResults=20&orderBy=-created`, client.authorization);
  if (ordered) return { comments: ordered.comments ?? [], total: ordered.total ?? ordered.comments?.length ?? 0 };
  const head = await readComments(site, `${base}?maxResults=1`, client.authorization);
  if (!head) return { comments: [], total: 0 };
  const total = head.total ?? head.comments?.length ?? 0;
  const startAt = Math.max(0, total - 20);
  const page = await readComments(site, `${base}?maxResults=20&startAt=${startAt}`, client.authorization);
  return { comments: page?.comments ?? [], total };
}

async function readComments(site: string, path: string, authorization: string) {
  try {
    return await jiraFetch<{ comments?: RawComment[]; total?: number }>(site, path, authorization);
  } catch (error) {
    if (error instanceof JiraRequestError && (error.status === 401 || error.status === 403)) throw error;
    return null;
  }
}

function mapComment(raw: RawComment, index: number): IssueComment {
  return {
    id: raw.id ?? String(index),
    author: raw.author?.displayName?.trim() || "Someone",
    created: raw.created ?? "",
    body: plainText(raw.body, 2_000),
  };
}

function mapLinks(links: NonNullable<JiraIssue["fields"]>["issuelinks"]): IssueLink[] {
  const mapped: IssueLink[] = [];
  for (const link of links ?? []) {
    const inward = link.inwardIssue;
    const outward = link.outwardIssue;
    const issue = inward ?? outward;
    if (!issue?.key) continue;
    mapped.push({
      relation: (inward ? link.type?.inward : link.type?.outward)?.trim() || "relates to",
      key: issue.key,
      summary: issue.fields?.summary?.trim() || "",
      status: issue.fields?.status?.name ?? "",
    });
    if (mapped.length >= 20) break;
  }
  return mapped;
}

function mapFiles(files: { id?: string; filename?: string; size?: number; mimeType?: string; created?: string; author?: JiraUser }[] | undefined): IssueFile[] {
  return (files ?? [])
    .filter((file) => file.filename)
    .map((file) => ({
      id: file.id,
      created: file.created,
      author: personName(file.author) ?? undefined,
      name: file.filename ?? "File",
      size: typeof file.size === "number" ? file.size : 0,
      mime: file.mimeType ?? "",
    }));
}

function names(items: { name?: string }[] | undefined) {
  return (items ?? []).map((item) => item.name?.trim() ?? "").filter(Boolean).slice(0, 12);
}

function personName(user: JiraUser | undefined) {
  return user?.displayName?.trim() || null;
}

export function plainText(value: unknown, limit = 12_000): string {
  const text = flatten(value)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length <= limit) return text;
  return `${text.slice(0, limit).trimEnd()}…`;
}

function excerpt(text: string, limit: number) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  const cut = flat.slice(0, limit);
  const word = cut.replace(/\s+\S*$/, "");
  return `${word || cut}…`;
}

function flatten(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return wikiToText(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map((item) => flatten(item)).join("");
  if (typeof value === "object") return adfNode(value as Record<string, unknown>);
  return "";
}

function adfNode(node: Record<string, unknown>): string {
  const type = typeof node.type === "string" ? node.type : "";
  if (type === "text") return typeof node.text === "string" ? node.text : "";
  if (type === "hardBreak") return "\n";
  if (type === "mention") {
    const attrs = node.attrs as { text?: string } | undefined;
    return attrs?.text ? `${attrs.text} ` : "";
  }
  const inner = Array.isArray(node.content) ? node.content.map((item) => flatten(item)).join("") : "";
  if (
    type === "paragraph" ||
    type === "heading" ||
    type === "blockquote" ||
    type === "listItem" ||
    type === "codeBlock" ||
    type === "bulletList" ||
    type === "orderedList"
  ) {
    return `${inner}\n`;
  }
  return inner;
}

function wikiToText(input: string) {
  return input
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\{code(?::[^}]*)?\}/gi, "")
    .replace(/\{noformat\}/gi, "")
    .replace(/\{quote\}/gi, "")
    .replace(/\{panel(?::[^}]*)?\}/gi, "")
    .replace(/\{color(?::[^}]*)?\}/gi, "")
    .replace(/!([^!\n]+)!/g, "")
    .replace(/\[~([^\]]+)\]/g, "@$1")
    .replace(/\[([^\]|\n]+)\|[^\]]+\]/g, "$1")
    .replace(/^\s*h[1-6]\.\s*/gm, "")
    .replace(/\{\{([^}]+)\}\}/g, "$1");
}

function publicJiraMessage(status: number, body: string) {
  if (status === 401 || status === 403) return "Jira rejected that email or API token.";
  if (status === 404) return "That site did not look like Jira. Check the URL.";
  try {
    const json = JSON.parse(body) as { errorMessages?: string[] };
    const message = json.errorMessages?.find((item) => typeof item === "string");
    if (message && message.length < 180 && !/token|password|authorization|basic/i.test(message)) {
      return message;
    }
  } catch {
    // Jira sometimes returns HTML. The status is enough.
  }
  return "Jira could not return your work just now.";
}

function isBlockedHost(hostname: string) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  if (host === "::1" || host === "0.0.0.0") return true;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const parts = ipv4.slice(1).map(Number);
    if (parts.some((part) => part > 255)) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    return false;
  }
  if (host.includes(":")) {
    return host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80") || host === "::1";
  }
  return false;
}

export function toCertificatePem(bytes: Buffer) {
  const text = bytes.toString("utf8");
  if (text.includes("BEGIN CERTIFICATE")) return text;
  const body = bytes.toString("base64").replace(/(.{64})/g, "$1\n");
  return `-----BEGIN CERTIFICATE-----\n${body}\n-----END CERTIFICATE-----\n`;
}

export function tlsErrorCode(error: unknown) {
  if (!error || typeof error !== "object") return undefined;
  const record = error as { code?: unknown; cause?: { code?: unknown } };
  if (typeof record.code === "string") return record.code;
  if (typeof record.cause?.code === "string") return record.cause.code;
  return undefined;
}

export async function jiraRequest(url: string, headers: Record<string, string>, options: { method?: "GET" | "POST" | "PUT"; body?: string } = {}) {
  if ((options.method && options.method !== "GET") || options.body !== undefined) throw new JiraRequestError(405, "Folio is read-only. Jira modifications are disabled.");
  // Trust configured roots (including NODE_EXTRA_CA_CERTS). Never follow issuer URLs to other hosts.
  return sendRequest(url, headers, options);
}

function sendRequest(url: string, headers: Record<string, string>, options: { method?: "GET" | "POST" | "PUT"; body?: string }) {
  const target = new URL(url);
  return new Promise<{ status: number; body: string; retryAfterMs?: number }>((resolve, reject) => {
    const req = https.request(
      {
        protocol: target.protocol,
        agent: jiraAgent,
        hostname: target.hostname,
        port: target.port || 443,
        path: `${target.pathname}${target.search}`,
        method: options.method ?? "GET",
        headers,
        servername: target.hostname,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          const retry = response.headers["retry-after"];
          const seconds = Number(retry);
          const retryAfterMs = retry ? (Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : Math.max(0, Date.parse(String(retry)) - Date.now())) : undefined;
          resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8"), retryAfterMs: Number.isFinite(retryAfterMs) ? retryAfterMs : undefined });
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(20_000, () => req.destroy(Object.assign(new Error("AbortError"), { name: "AbortError" })));
    req.end(options.body);
  });
}

// Stream bytes without UTF-8 conversion or buffering an entire attachment.
export function jiraBinary(url: string, authorization: string, signal?: AbortSignal, range?: string) {
  const target = new URL(url);
  return new Promise<{
    status: number; stream: import("node:http").IncomingMessage; location?: string;
    length?: string; contentRange?: string; acceptRanges?: string;
  }>((resolve, reject) => {
    const request = https.request({
      protocol: "https:", agent: jiraAgent, hostname: target.hostname, port: target.port || 443,
      path: target.pathname + target.search, method: "GET", servername: target.hostname,
      signal, headers: { Authorization: authorization, Accept: "*/*", ...(range ? { Range: range } : {}) },
    }, (response) => resolve({
      status: response.statusCode ?? 0, stream: response, location: response.headers.location,
      length: response.headers["content-length"], contentRange: response.headers["content-range"],
      acceptRanges: response.headers["accept-ranges"],
    }));
    request.on("error", reject);
    request.setTimeout(20000, () => request.destroy(new Error("Attachment download timed out.")));
    request.end();
  });
}
