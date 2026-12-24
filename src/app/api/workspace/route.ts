import {workspaceSourceEnabled} from "@/lib/workspace-sources";
import { cookies } from "next/headers";
import { findSession } from "@/lib/accounts";
import { SESSION_COOKIE } from "@/lib/session";
import { JiraRequestError } from "@/lib/jira";
import { loadJiraWorkspace } from "@/lib/jira-workspace";
import { parseExplorerQuery } from "@/lib/workspace-model";
import { sampleWorkspace } from "@/lib/workspace-sample";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
export async function GET(request: Request) {
  const visitor = await findSession((await cookies()).get(SESSION_COOKIE)?.value ?? "");
  if (!visitor) return json({ error: "Sign in to explore Jira." }, 401);
  let query;
  try { query = parseExplorerQuery(new URL(request.url).searchParams); }
  catch (error) { return json({ error: error instanceof Error ? error.message : "Invalid request." }, 400); }
  if (visitor.kind === "sample") return json(sampleWorkspace(query));
  if(!workspaceSourceEnabled(visitor.account.workspaceSources,"jira"))return json({error:"Jira is turned off in Workspace sources."},403);
  if (!visitor.jira) return json({ error: "Connect Jira to explore your workspace.", needsKey: true }, 401);
  try {
    return json(await loadJiraWorkspace({ mode: "live", ...visitor.jira }, query));
  } catch (error) {
    if (error instanceof JiraRequestError) {
      if (error.status === 403) return json({ error: "Your Jira account does not have permission to read this resource." }, 403);
      if (error.status === 404) return json({ error: "This resource is unavailable. Check the selection and whether your Jira edition supports this feature." }, 404);
      if (error.status === 401) return json({ error: "Your Jira connection has expired. Reconnect your account.", needsKey: true }, 401);
      if (error.status === 429) return json({ error: "Jira is rate limiting requests. Wait a moment and try again." }, 429);
      return json({ error: error.message }, error.status === 400 ? 400 : 502);
    }
    return json({ error: "Could not load this Jira view. Please try again." }, 502);
  }
}
