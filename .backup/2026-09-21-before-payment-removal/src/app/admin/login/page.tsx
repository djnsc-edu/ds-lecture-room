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
        <h1>{ACADEMY} 관리자</h1>
        <p className="sub">선생님 전용</p>

        <div className="field">
          <label htmlFor="password">비밀번호</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>

        {state.error && <p className="err" style={{ padding: "4px 0 0" }}>{state.error}</p>}

        <button className="btn" type="submit" disabled={pending}>
          {pending ? "확인 중…" : "들어가기"}
        </button>
      </form>
    </div>
  );
}
