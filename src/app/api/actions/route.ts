/** Retired write endpoint. No credentials, request bodies or provider clients are opened. */
function readOnly() {
  return Response.json({ error: "Folio is read-only. Open the ticket in Jira or Azure DevOps to make changes.", code: "READ_ONLY" }, { status: 403, headers: { "Cache-Control": "no-store" } });
}
export const GET = readOnly;
export const POST = readOnly;
export const PUT = readOnly;
export const PATCH = readOnly;
export const DELETE = readOnly;
