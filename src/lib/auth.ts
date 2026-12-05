import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/**
 * Google 로그인(Supabase Auth) 보조 장치.
 *
 * Supabase Auth 로는 **Google 인증만** 받아 검증된 이메일을 얻습니다.
 * 그 뒤에는 우리 자체 세션 쿠키(lib/session.ts)를 발급하므로,
 * Google 로그인과 수강 코드 로그인이 같은 "학생 세션" 모델이 됩니다.
 *
 * URL·ANON 키가 없거나 Supabase 에서 Google provider 를 안 켜면 동작하지 않습니다.
 * 그 경우 Google 버튼은 비활성으로만 보이고, 수강 코드 로그인은 그대로 됩니다.
 */
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

/** Google 로그인을 시도해 볼 수 있는 상태인지 (키가 둘 다 있는지). */
export const GOOGLE_LOGIN_ENABLED = Boolean(URL && ANON && !URL.includes("xxxxxxxx"));

/** OAuth 콜백에서 코드 교환·유저 조회에 쓰는 서버 Auth 클라이언트. PKCE 쿠키를 다룹니다. */
export async function authServerClient() {
  const store = await cookies();
  return createServerClient(URL, ANON, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server Component 에서 호출되면 set 이 막힙니다 — 콜백 라우트에서만 씁니다.
        }
      },
    },
  });
}
