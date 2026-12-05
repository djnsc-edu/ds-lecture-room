import { NextResponse } from "next/server";
import { authServerClient, GOOGLE_LOGIN_ENABLED } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { setSession } from "@/lib/session";
import { setPendingLink } from "@/lib/auth-link";

/**
 * Google 로그인 콜백.
 *
 * Supabase 로 코드를 교환해 **검증된 이메일**만 받아옵니다.
 *   - 그 이메일이 이미 학생과 연결돼 있으면 → 우리 세션 발급 후 /my
 *   - 아니면 → 연결 화면(/login/link)으로. 이메일·이름은 서명 쿠키로 넘깁니다.
 * 자격 판단(checkAccess)과 무관합니다. 여기서는 "누구인지"만 정합니다.
 */
function safeNext(raw: string | null) {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/my";
  return raw;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = url.origin;
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));

  if (!GOOGLE_LOGIN_ENABLED || !code) {
    return NextResponse.redirect(`${origin}/login/code`);
  }

  const supabase = await authServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  const email = data?.user?.email?.toLowerCase();
  if (error || !email) {
    return NextResponse.redirect(`${origin}/login?e=google`);
  }
  const meta = (data.user.user_metadata ?? {}) as { full_name?: string; name?: string };
  const name = String(meta.full_name || meta.name || "").trim();

  // Google 세션은 더 쓰지 않습니다 — 우리 세션만 씁니다.
  await supabase.auth.signOut();

  const { data: existing } = await db
    .from("students")
    .select("id, active")
    .eq("email", email)
    .maybeSingle();

  if (existing) {
    if (!existing.active) return NextResponse.redirect(`${origin}/login?e=inactive`);
    await setSession("student", existing.id);
    return NextResponse.redirect(`${origin}${next}`);
  }

  // 아직 학생과 연결 안 됨 → 연결 화면으로.
  await setPendingLink({ email, name });
  const linkNext = next !== "/my" ? `?next=${encodeURIComponent(next)}` : "";
  return NextResponse.redirect(`${origin}/login/link${linkNext}`);
}
