import {workspaceSourceEnabled} from "./workspace-sources";
import { expectedOrigin } from "./service-security";
import { cookies } from "next/headers";
import { findSession } from "./accounts";
import { SESSION_COOKIE } from "./session";
import { JiraRequestError } from "./jira";
export async function liveVisitor() {
  const visitor = await findSession((await cookies()).get(SESSION_COOKIE)?.value ?? "");
  if (!visitor) throw new JiraRequestError(401, "Sign in to continue.");
  if (visitor.kind !== "account" || !visitor.jira) throw new JiraRequestError(400, "Connect your Jira account to use this feature.");
  if(!workspaceSourceEnabled(visitor.account.workspaceSources,"jira"))throw new JiraRequestError(403,"Jira is turned off in Workspace sources.");
  return { account: visitor.account, auth: { mode: "live" as const, ...visitor.jira } };
}
export function requireSameOrigin(request: Request) {
  if (request.headers.get("origin") !== expectedOrigin(request) || request.headers.get("x-folio-action") !== "1") throw new JiraRequestError(403, "This action must be submitted from Folio.");
}
export const privateJson = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
export function actionError(error: unknown) {
  const status = error instanceof JiraRequestError && [400, 401, 403, 404, 409, 416, 429].includes(error.status) ? error.status : 502;
  return privateJson({ error: error instanceof JiraRequestError ? error.message : "Could not complete this request." }, status);
}
