"use client";

import { useActionState } from "react";
import { adminLogin, type AdminLoginState } from "../actions";
import { ACADEMY } from "@/lib/config";

const initial: AdminLoginState = { error: "" };

export default function AdminLoginPage() {
  const [state, formAction, pending] = useActionState(adminLogin, initial);

  return (
    <div className="login-wrap">
      <form className="login-card" action={formAction}>
        <img src="/logo.png" alt="" className="login-logo" width={131} height={72} />
        <h1>{ACADEMY} 관리자</h1>
        <p className="sub">선생님 전용</p>

        <div className="field">
          <label htmlFor="login_id">아이디</label>
          <input id="login_id" name="login_id" autoComplete="username" placeholder="선생님 아이디" />
        </div>

        <div className="field">
          <label htmlFor="password">비밀번호</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>

        {state.error && <p className="err" style={{ padding: "4px 0 0" }}>{state.error}</p>}

        <button className="btn" type="submit" disabled={pending}>
          {pending ? "확인 중…" : "들어가기"}
        </button>

        <p className="login-foot">
          아이디를 비우고 원장 마스터 비밀번호만 넣으면 전체 관리자로 들어갑니다.
        </p>
      </form>
    </div>
  );
}
