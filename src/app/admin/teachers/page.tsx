import Nav from "../Nav";
import { addTeacher, resetTeacherPassword, toggleTeacher } from "../actions";
import { requireOwner } from "@/lib/teacher";
import { db, type Course, type Teacher } from "@/lib/supabase";
import { fmtDateTime } from "@/lib/config";

export const dynamic = "force-dynamic";

/** 선생님 계정 관리 — 원장만 들어옵니다. */
export default async function TeachersPage() {
  const me = await requireOwner();

  const [{ data: teachers }, { data: courses }] = await Promise.all([
    db.from("teachers").select("*").order("created_at"),
    db.from("courses").select("id, title, teacher_id"),
  ]);
  const list = (teachers ?? []) as Teacher[];
  const courseList = (courses ?? []) as Pick<Course, "id" | "title" | "teacher_id">[];
  const coursesOf = (tid: string) => courseList.filter((c) => c.teacher_id === tid);

  return (
    <>
      <Nav current="teachers" />
      <div className="wrap stack">
        <div className="panel">
          <div className="panel-head">
            <h2>선생님 계정 만들기</h2>
            <span className="meta">아이디와 비밀번호를 정해서 알려 주세요</span>
          </div>
          <form action={addTeacher} className="form">
            <div className="field">
              <label htmlFor="name">이름</label>
              <input id="name" name="name" placeholder="김민수" required />
            </div>
            <div className="field">
              <label htmlFor="login_id">아이디</label>
              <input id="login_id" name="login_id" autoComplete="off" placeholder="minsu" required />
            </div>
            <div className="field">
              <label htmlFor="password">비밀번호</label>
              <input id="password" name="password" type="password" autoComplete="new-password" minLength={4} required />
            </div>
            <div className="field">
              <label htmlFor="role">권한</label>
              <select id="role" name="role" defaultValue="teacher">
                <option value="teacher">선생님 — 자기 강좌만</option>
                <option value="owner">원장 — 전체</option>
              </select>
            </div>
            <div className="wide">
              <button className="btn" type="submit">계정 만들기</button>
            </div>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>선생님 목록</h2>
            <span className="meta">{list.length}명</span>
          </div>

          {list.length === 0 ? (
            <p className="empty">아직 만든 계정이 없습니다. 지금은 마스터 비밀번호로만 들어올 수 있습니다.</p>
          ) : (
            list.map((t) => {
              const mine = coursesOf(t.id);
              const isMe = t.id === me.id;
              return (
                <div key={t.id} className="admin-row" style={{ opacity: t.active ? 1 : 0.5 }}>
                  <div className="admin-row-head">
                    <span className="avatar">{t.name.slice(0, 1)}</span>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <div className="lesson-title">
                        {t.name}
                        {isMe && <span className="tiny" style={{ marginLeft: 8 }}>(나)</span>}
                      </div>
                      <div className="lesson-meta">
                        <span className="num">@{t.login_id}</span>
                        <i className="dot" />
                        <span>{fmtDateTime(t.created_at)}</span>
                        {mine.length > 0 && (
                          <>
                            <i className="dot" />
                            <span>담당 {mine.map((c) => c.title).join(", ")}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <span className={t.role === "owner" ? "badge b-new" : "badge b-done"}>
                      {t.role === "owner" ? "원장" : "선생님"}
                    </span>
                    {!t.active && <span className="badge b-none">중지</span>}
                    {!isMe && (
                      <form action={toggleTeacher}>
                        <input type="hidden" name="id" value={t.id} />
                        <input type="hidden" name="active" value={String(t.active)} />
                        <button className="ghost-btn" type="submit">{t.active ? "로그인 중지" : "다시 켜기"}</button>
                      </form>
                    )}
                  </div>

                  <details>
                    <summary>비밀번호 바꾸기</summary>
                    <form action={resetTeacherPassword} className="inline-form">
                      <input type="hidden" name="id" value={t.id} />
                      <input name="password" type="password" autoComplete="new-password" minLength={4} placeholder="새 비밀번호" required />
                      <button className="ghost-btn" type="submit">바꾸기</button>
                    </form>
                  </details>
                </div>
              );
            })
          )}

          <p className="legend" style={{ display: "block" }}>
            선생님은 <b>강좌 메뉴에서 담당으로 지정된 강좌</b>와 그 회차·학생·질문·공지만 봅니다.
            원장은 전부 봅니다. 아이디 없이 <b>마스터 비밀번호</b>(.env 의 ADMIN_PASSWORD)로도 원장 권한으로 들어올 수 있습니다.
          </p>
        </div>
      </div>
    </>
  );
}
