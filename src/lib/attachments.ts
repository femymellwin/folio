import { Readable } from "node:stream";
import { JiraRequestError, jiraFetch, jiraBinary, openClient } from "./jira.ts";
import { record } from "./jira-workspace.ts";
import type { LiveSession } from "./types";

export function safeAttachmentUrl(site: string, content: unknown) {
  if (typeof content !== "string") throw new JiraRequestError(404, "Jira did not provide an attachment download URL.");
  const url = new URL(content, site);
  const expected = new URL(site);
  if (url.protocol !== "https:" || url.origin !== expected.origin || url.username || url.password) throw new JiraRequestError(502, "Jira returned an unsupported attachment download location.");
  return url;
}
export function attachmentDisposition(name: string) {
  const clean = name.replace(/[\r\n\x00-\x1f\x7f/\\]/g, "_").slice(0, 200) || "attachment";
  const ascii = clean.replace(/[^\x20-\x7e]/g, "_").replace(/[";]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean).replace(/['()*]/g, (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase())}`;
}
export async function attachmentDownload(auth: LiveSession, key: string, id: string, signal?: AbortSignal, range?: string | null) {
  if (!/^[A-Z][A-Z0-9_]{0,30}-\d{1,12}$/.test(key) || !/^\d{1,30}$/.test(id)) throw new JiraRequestError(400, "Invalid issue or attachment ID.");
  if (range && (!/^bytes=(?:\d+-\d*|-\d+)$/.test(range) || range.length > 80)) throw new JiraRequestError(400, "Unsupported byte range.");
  const client = await openClient(auth);
  const base = "/rest/api/" + (client.product === "cloud" ? "3" : "2");
  // Live membership check prevents stale cache links from granting file access.
  const raw = await jiraFetch<{ fields?: { attachment?: unknown[] } }>(auth.site, base + "/issue/" + key + "?fields=attachment", client.authorization);
  const file = (raw.fields?.attachment ?? []).map(record).find((file) => String(file.id) === id);
  if (!file) throw new JiraRequestError(404, "This attachment is not available on the selected issue.");
  let url = client.product === "cloud" ? new URL(base + "/attachment/content/" + id + "?redirect=false", auth.site) : safeAttachmentUrl(auth.site, file.content);
  for (let redirects = 0; redirects <= 4; redirects++) {
    const response = await jiraBinary(url.href, client.authorization, signal, range ?? undefined);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      response.stream.destroy();
      if (!response.location) break;
      // Credentials are never forwarded to another origin.
      url = safeAttachmentUrl(auth.site, new URL(response.location, url).href);
      continue;
    }
    if (![200, 206].includes(response.status)) {
      response.stream.destroy();
      throw new JiraRequestError(response.status, response.status === 403 ? "Jira denied access to this attachment." : response.status === 416 ? "The requested file range is unavailable." : "Jira could not download this attachment.");
    }
    if (response.status === 200 && response.length && typeof file.size === "number" && Number(response.length) !== file.size) {
      response.stream.destroy();
      throw new JiraRequestError(502, "Jira returned an unexpected file size. Open the attachment in Jira to check it.");
    }
    const headers: Record<string, string> = {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": attachmentDisposition(String(file.filename ?? "attachment")),
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    };
    if (response.length && /^\d+$/.test(response.length)) headers["Content-Length"] = response.length;
    if (response.contentRange && /^bytes \d+-\d+\/\d+$/.test(response.contentRange)) headers["Content-Range"] = response.contentRange;
    if (response.acceptRanges === "bytes") headers["Accept-Ranges"] = "bytes";
    return { body: Readable.toWeb(response.stream) as ReadableStream<Uint8Array>, headers, status: response.status, filename: String(file.filename), size: Number(file.size) };
  }
  throw new JiraRequestError(502, "Jira redirected this attachment too many times.");
}
