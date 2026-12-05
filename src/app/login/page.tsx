import Link from "next/link";
import GoogleButton from "../GoogleButton";
import { ACADEMY } from "@/lib/config";

const ERR: Record<string, string> = {
  google: "Google 로그인에 실패했습니다. 다시 시도해 주세요.",
  inactive: "현재 수강 중이 아닙니다. 선생님께 문의해 주세요.",
  toomany: "수강 코드 확인 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.",
};

/** 주 로그인 — Google. 수강 코드 로그인은 /login/code 로. */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; e?: string }>;
}) {
  const { next, e } = await searchParams;
  const codeHref = `/login/code${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <div className="login-wrap">
      <div className="login-card">
        <img src="/logo.png" alt="" className="login-logo" width={131} height={72} />
        <h1>{ACADEMY} 강의실</h1>
        <p className="sub">로그인하고 시작하세요</p>

        {e && ERR[e] && <p className="err" style={{ padding: "4px 0 10px" }}>{ERR[e]}</p>}

        <GoogleButton next={next} />

        <div className="or-line"><span>또는</span></div>

        <Link href={codeHref} className="btn block ghost">수강 코드로 로그인</Link>

        <p className="login-foot">
          처음이시면 Google로 로그인하면 바로 시작할 수 있어요.
          <br />이미 수강 중이면 다음 화면에서 수강 코드를 한 번만 입력합니다.
        </p>
      </div>
    </div>
  );
}
