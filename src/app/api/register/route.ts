import { guardMutation } from "@/lib/service-security";
import { cookies } from "next/headers";
import { AccountError, registerAccount } from "@/lib/accounts";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { name?: unknown; email?: unknown; password?: unknown } | null;
  const name = body?.name;
  const limited = guardMutation(request, "register", typeof body?.email === "string" ? body.email : "");
  if (limited) return limited;
  const email = body?.email;
  const password = body?.password;
  if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string") {
    return json({ error: "Enter your name, email, and password." }, 400);
  }
  try {
    const created = await registerAccount({ name, email, password });
    const jar = await cookies();
    jar.set(SESSION_COOKIE, created.sessionId, sessionCookieOptions());
    return json({ account: { name: created.account.name, email: created.account.email }, needsKey: true });
  } catch (error) {
    const message = error instanceof AccountError ? error.message : "Could not create that account.";
    return json({ error: message }, 400);
  }
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
