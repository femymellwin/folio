import { cookies } from "next/headers";
import { connectionStatus, findSession } from "@/lib/accounts";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Connection status for the signed-in account. Tokens are never returned. */
export async function GET() {
  const visitor = await findSession((await cookies()).get(SESSION_COOKIE)?.value ?? "");
  if (!visitor || visitor.kind !== "account") return Response.json({ error: "Sign in to manage connections." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  return Response.json(await connectionStatus(visitor.account.id), { headers: { "Cache-Control": "no-store" } });
}
