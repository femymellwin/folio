import type { Session } from "./types";

export const SESSION_COOKIE = "folio_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 14;

export function encodeSession(session: Session) {
  return Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
}

export function decodeSession(value: string | undefined | null): Session | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<Session>;
    if (parsed.mode === "sample") return { mode: "sample" };
    if (
      parsed.mode === "live" &&
      typeof parsed.site === "string" &&
      typeof parsed.email === "string" &&
      typeof parsed.token === "string"
    ) {
      return {
        mode: "live",
        site: parsed.site,
        email: parsed.email,
        token: parsed.token,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  };
}
