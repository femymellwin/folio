import {workspaceSourceEnabled} from "@/lib/workspace-sources";
import { cookies } from "next/headers";
import { findSession } from "@/lib/accounts";
import { JiraRequestError, loadIssue } from "@/lib/jira";
import { sampleDetail } from "@/lib/sample";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ key: string }> }) {
  const { key } = await context.params;
  const jar = await cookies();
  const visitor = await findSession(jar.get(SESSION_COOKIE)?.value ?? "");
  if (!visitor) return json({ error: "Sign in to read an issue." }, 401);
  if (visitor.kind === "sample") {
    const detail = sampleDetail(decodeURIComponent(key));
    if (!detail) return json({ error: "That issue is not on the sample desk." }, 404);
    return json(detail);
  }
  if(!workspaceSourceEnabled(visitor.account.workspaceSources,"jira"))return json({error:"Jira is turned off in Workspace sources."},403);
  if (!visitor.jira) return json({ error: "Add your API key to read issues.", needsKey: true }, 401);

  try {
    return json(await loadIssue({ mode: "live", ...visitor.jira }, decodeURIComponent(key)));
  } catch (error) {
    if (error instanceof JiraRequestError && error.status === 404) {
      return json({ error: "Jira could not find that issue." }, 404);
    }
    if (error instanceof JiraRequestError && (error.status === 401 || error.status === 403)) {
      return json({ error: error.message, needsKey: true }, 401);
    }
    const message = error instanceof Error ? error.message : "Could not open that issue.";
    const status = error instanceof JiraRequestError && error.status === 400 ? 400 : 502;
    return json({ error: message }, status);
  }
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
