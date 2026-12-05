import { redirect } from "next/navigation";
import { linkByCode, createOnline } from "./actions";
import { getPendingLink } from "@/lib/auth-link";
import { ACADEMY } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * Google 로그인은 됐지만 아직 학생과 연결 안 된 상태에서 보이는 화면.
 *   이미 수강 중 → 수강 코드로 연결
 *   처음 → 온라인 전용 학생으로 새로 시작
 */
export default async function LinkPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; e?: string }>;
}) {
  const pending = await getPendingLink();
  if (!pending) redirect("/login");
  const { next, e } = await searchParams;
  const nextVal = next ?? "/my";

  return (
    <div className="login-wrap">
      <div className="login-card wide-card">
        <h1>{ACADEMY} 수강 연결</h1>
        <p className="sub">{pending.email} 으로 로그인했어요</p>

        {e && <p className="err" style={{ padding: "4px 0 10px" }}>{e}</p>}

        <form action={linkByCode} className="link-block">
          <p className="link-q">이미 수강 중이신가요?</p>
          <input type="hidden" name="next" value={nextVal} />
          <div className="field">
            <label htmlFor="code">수강 코드 (6자리)</label>
            <input id="code" name="code" inputMode="numeric" maxLength={6} autoComplete="off" required />
          </div>
          <button className="btn block" type="submit">이 계정에 연결하기</button>
          <p className="hint" style={{ textAlign: "left" }}>선생님께 받은 6자리 코드를 넣으면 지금 Google 계정과 연결됩니다.</p>
        </form>

        <div className="or-line"><span>또는</span></div>

        <form action={createOnline} className="link-block">
          <p className="link-q">처음이신가요?</p>
          <input type="hidden" name="next" value={nextVal} />
          <div className="field">
            <label htmlFor="name">이름</label>
            <input id="name" name="name" defaultValue={pending.name} autoComplete="name" required />
          </div>
          <div className="field">
            <label htmlFor="phone">학생 연락처</label>
            <input id="phone" name="phone" inputMode="tel" placeholder="010-0000-0000" autoComplete="tel" required />
          </div>
          <div className="field">
            <label htmlFor="parent_phone">학부모 연락처 (선택)</label>
            <input id="parent_phone" name="parent_phone" inputMode="tel" placeholder="010-0000-0000" />
          </div>
          <button className="btn block ghost" type="submit">온라인 수강으로 시작하기</button>
        </form>
      </div>
    </div>
  );
}
