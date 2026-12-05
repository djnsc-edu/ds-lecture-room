"use client";

import Link from "next/link";
import { use } from "react";
import { useActionState } from "react";
import { login, type LoginState } from "./actions";
import { ACADEMY } from "@/lib/config";

const initial: LoginState = { error: "" };

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = use(searchParams);
  const [state, formAction, pending] = useActionState(login, initial);

  return (
    <div className="login-wrap">
      <form className="login-card" action={formAction}>
        <img src="/logo.png" alt="" className="login-logo" width={131} height={72} />
        <h1>{ACADEMY} 강의실</h1>
        <p className="sub">수강생 전용입니다</p>

        <input type="hidden" name="next" value={next ?? "/my"} />

        <div className="field">
          <label htmlFor="name">이름</label>
          <input id="name" name="name" autoComplete="name" required />
        </div>

        <div className="field">
          <label htmlFor="code">수강 코드 (6자리)</label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            maxLength={6}
            autoComplete="off"
            required
          />
        </div>

        {state.error && <p className="err" style={{ padding: "4px 0 0" }}>{state.error}</p>}

        <button className="btn block" type="submit" disabled={pending}>
          {pending ? "확인 중…" : "들어가기"}
        </button>

        <p className="login-foot">
          수강 코드는 선생님께 받으세요.
          <br />한 번 들어가면 30일간 유지됩니다.
        </p>

        <p className="login-foot">
          처음이신가요? <Link href="/signup" className="btn-link">수강 신청하기</Link>
        </p>
      </form>
    </div>
  );
}
