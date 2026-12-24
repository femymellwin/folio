import {workspaceSourceEnabled} from "@/lib/workspace-sources";
import { sprintAnalytics } from "@/lib/sprint-analytics";
import { sprintFocus } from "@/lib/ado";
import { cachedMyItems } from "@/lib/ado-cache";
import { cookies } from "next/headers";
import { findSession } from "@/lib/accounts";
import { AdoError, transportFor, hierarchyItems, itemHistory, listIterations, listProjects, listTeams, myItems, orgTags, sprintView } from "@/lib/ado";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Read-only Azure DevOps data for the signed-in account. The PAT stays on the server. */
export async function GET(request: Request) {
  const visitor = await findSession((await cookies()).get(SESSION_COOKIE)?.value ?? "");
  if (!visitor || visitor.kind !== "account") return json({ error: "Sign in to read Azure DevOps." }, 401);
  if(!workspaceSourceEnabled(visitor.account.workspaceSources,"ado"))return json({error:"Azure DevOps is turned off in Workspace sources."},403);
  if (!visitor.ado) return json({ error: "Connect Azure DevOps to use this view.", needsAdo: true }, 401);
  const params = new URL(request.url).searchParams;
  const action = params.get("action") ?? "";
  const org = params.get("org") ?? "";
  const project = params.get("project") ?? "";
  const team = params.get("team") ?? "";
  const { orgs } = visitor.ado;
  if (action !== "orgs" && !orgs.includes(org)) return json({ error: "Choose one of your connected organizations." }, 400);
  const get = transportFor(visitor.ado, org);
  const tag = orgTags(orgs).get(org) ?? "ADO";
  try {
    switch (action) {
      case "orgs": return json({ orgs, user: visitor.ado.user });
      case "projects": return json({ projects: await listProjects(get, org) });
      case "teams": return json({ teams: await listTeams(get, org, project) });
      case "iterations": return json({ iterations: await listIterations(get, org, project, team) });
      case "sprint": return json(await sprintView(get, org, tag, project, team, params.get("iteration") ?? ""));
      case "focus": return json(await sprintFocus(get,org,tag,project,team,params.get("iteration")??""));
      case "tree": return json(await hierarchyItems(get, org, tag, project, team, params.get("closed") === "1"));
      case "mine": return json(await cachedMyItems(visitor.account.id, org, tag, () => myItems(get, org, tag)));
      case "analytics": { const view = await sprintView(get, org, tag, project, team, params.get("iteration") ?? ""); return json(await sprintAnalytics(get, org, tag, project, team, view.iteration.id, view.items)); }
      case "history": return json({ rows: await itemHistory(get, org, project, Number(params.get("id"))) });
      default: return json({ error: "Unknown Azure DevOps view." }, 400);
    }
  } catch (error) {
    if (error instanceof AdoError) return json({ error: error.message, needsAdo: error.status === 401 }, error.status === 401 ? 401 : error.status === 403 ? 403 : error.status === 404 ? 404 : error.status === 429 ? 429 : error.status === 400 ? 400 : 502);
    return json({ error: "Could not load this Azure DevOps view." }, 502);
  }
}
