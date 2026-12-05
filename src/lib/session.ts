import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { SESSION_DAYS } from "./config";

const COOKIE = "dosung_session";

export type Session = { sid: string; role: "student" | "admin"; exp: number };

function sign(body: string) {
  return createHmac("sha256", process.env.SESSION_SECRET || "dev-only-secret")
    .update(body)
    .digest("base64url");
}

function seal(s: Session) {
  const body = Buffer.from(JSON.stringify(s)).toString("base64url");
  return `${body}.${sign(body)}`;
}

function unseal(token: string | undefined): Session | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  if (sig.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString()) as Session;
    return s.exp > Date.now() ? s : null;
  } catch {
    return null;
  }
}

export async function setSession(role: "student" | "admin", sid: string) {
  const store = await cookies();
  const exp = Date.now() + SESSION_DAYS * 86400 * 1000;
  store.set(COOKIE, seal({ sid, role, exp }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

export async function getSession(): Promise<Session | null> {
  return unseal((await cookies()).get(COOKIE)?.value);
}
