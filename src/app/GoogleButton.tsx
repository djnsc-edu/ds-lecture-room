"use client";

import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

/**
 * Google 로그인 버튼.
 * Supabase URL + ANON 키가 없으면 비활성 안내만 보여 줍니다(수강 코드 로그인은 그대로 됨).
 * 누르면 Supabase Auth 로 Google 인증 → /auth/callback 으로 돌아옵니다.
 */
export default function GoogleButton({ next }: { next?: string }) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const enabled = Boolean(url && anon);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const go = async () => {
    if (!enabled) return;
    setBusy(true);
    setErr(null);
    try {
      const supabase = createBrowserClient(url!, anon!);
      const redirectTo = `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}`;
      const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
      if (error) {
        setErr("Google 로그인을 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        setBusy(false);
      }
      // 성공하면 Google 로 이동하므로 이 뒤는 실행되지 않습니다.
    } catch {
      setErr("Google 로그인을 시작하지 못했습니다.");
      setBusy(false);
    }
  };

  if (!enabled) {
    return (
      <div>
        <button className="btn block google-btn" type="button" disabled aria-disabled>
          <GoogleMark /> Google로 로그인
        </button>
        <p className="login-foot">Google 로그인은 준비 중입니다. 아래 <b>수강 코드</b>로 들어와 주세요.</p>
      </div>
    );
  }

  return (
    <div>
      <button className="btn block google-btn" type="button" onClick={go} disabled={busy}>
        <GoogleMark /> {busy ? "이동 중…" : "Google로 로그인"}
      </button>
      {err && <p className="err" style={{ padding: "8px 0 0" }}>{err}</p>}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden style={{ verticalAlign: "-3px", marginRight: 8 }}>
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}
