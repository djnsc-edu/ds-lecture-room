import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

/**
 * Google 로그인에서 "이메일은 확인됐지만 아직 학생과 연결 안 됨" 상태를 잠깐 들고 있는 쿠키.
 * 콜백(/auth/callback)이 심고, 연결 화면(/login/link)과 그 액션이 읽습니다.
 * 서명(HMAC)해서 위조를 막고, 15분 뒤 만료됩니다. tries 로 연결 시도 횟수를 제한합니다.
 */
const COOKIE = "dosung_link";
const TTL_MS = 15 * 60 * 1000;
export const MAX_LINK_TRIES = 5;

export type PendingLink = { email: string; name: string; tries: number; exp: number };

function sign(body: string) {
  return createHmac("sha256", process.env.SESSION_SECRET || "dev-only-secret").update(body).digest("base64url");
}

export async function setPendingLink(p: { email: string; name: string; tries?: number }) {
  const data: PendingLink = { email: p.email, name: p.name, tries: p.tries ?? 0, exp: Date.now() + TTL_MS };
  const body = Buffer.from(JSON.stringify(data)).toString("base64url");
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(TTL_MS / 1000),
  });
}

export async function getPendingLink(): Promise<PendingLink | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  if (sig.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as PendingLink;
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}

export async function clearPendingLink() {
  (await cookies()).delete(COOKIE);
}
