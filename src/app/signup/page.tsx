"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signup, type SignupState } from "./actions";
import { ACADEMY } from "@/lib/config";

const initial: SignupState = { error: "" };

export default function SignupPage() {
  const [state, formAction, pending] = useActionState(signup, initial);

  if (state.code) {
    return (
      <div className="login-wrap">
        <div className="login-card">
          <h1>수강 코드 발급</h1>
          <p className="sub">{state.name} 학생, 반갑습니다</p>

          <div className="code-box">
            <span className="lbl">내 수강 코드</span>
            <b className="num">{state.code}</b>
          </div>

          <p className="login-foot" style={{ marginTop: 14 }}>
            이 번호를 꼭 저장해 두세요.
            <br />다음부터는 <b>이름 + 이 코드</b>로 들어옵니다.
          </p>

          <Link href="/courses" className="btn block" style={{ marginTop: 16 }}>
            강좌 둘러보기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="login-wrap">
      <form className="login-card" action={formAction}>
        <h1>{ACADEMY} 수강 신청</h1>
        <p className="sub">이름과 연락처만 있으면 됩니다</p>

        <div className="field">
          <label htmlFor="name">이름</label>
          <input id="name" name="name" autoComplete="name" required />
        </div>

        <div className="field">
          <label htmlFor="phone">학생 연락처</label>
          <input
            id="phone"
            name="phone"
            inputMode="tel"
            placeholder="010-0000-0000"
            autoComplete="tel"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="parent_phone">학부모 연락처 (선택)</label>
          <input id="parent_phone" name="parent_phone" inputMode="tel" placeholder="010-0000-0000" />
        </div>

        <div className="field">
          <label htmlFor="note">학년 · 학교 (선택)</label>
          <input id="note" name="note" placeholder="고2 · ○○고" />
        </div>

        {state.error && <p className="err" style={{ padding: "4px 0 0" }}>{state.error}</p>}

        <button className="btn block" type="submit" disabled={pending}>
          {pending ? "등록 중…" : "수강 코드 받기"}
        </button>

        <p className="login-foot">
          이미 코드가 있으시면 <Link href="/login" className="btn-link">들어가기</Link>
        </p>
      </form>
    </div>
  );
}
