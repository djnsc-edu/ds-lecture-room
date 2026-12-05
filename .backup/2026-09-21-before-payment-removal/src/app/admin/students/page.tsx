import Nav from "../Nav";
import {
  requireAdmin,
  addStudent,
  toggleStudent,
  resetCode,
  grantCourse,
  revokeCourse,
} from "../actions";
import { db, type Course, type Student } from "@/lib/supabase";
import { daysLeft } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function StudentsPage() {
  await requireAdmin();

  const [{ data: students }, { data: courses }, { data: enrollments }] = await Promise.all([
    db.from("students").select("*").order("active", { ascending: false }).order("name"),
    db.from("courses").select("*").order("created_at", { ascending: false }),
    db.from("enrollments").select("*"),
  ]);

  const roster = (students ?? []) as Student[];
  const courseList = (courses ?? []) as Course[];
  const titleOf = new Map(courseList.map((c) => [c.id, c.title]));

  const myCourses = (sid: string) =>
    ((enrollments ?? []) as any[]).filter((e) => e.student_id === sid && e.status === "active");

  return (
    <>
      <Nav current="students" />
      <div className="wrap stack">
        <div className="panel">
          <div className="panel-head">
            <h2>학생 등록</h2>
            <span className="meta">수강 코드는 자동으로 만들어집니다</span>
          </div>
          <form action={addStudent} className="form">
            <div className="field">
              <label htmlFor="name">이름</label>
              <input id="name" name="name" required />
            </div>
            <div className="field">
              <label htmlFor="phone">학생 연락처</label>
              <input id="phone" name="phone" inputMode="tel" placeholder="010-0000-0000" required />
            </div>
            <div className="field">
              <label htmlFor="parent_phone">학부모 연락처 (선택)</label>
              <input id="parent_phone" name="parent_phone" inputMode="tel" placeholder="010-0000-0000" />
            </div>
            <div className="field">
              <label htmlFor="note">메모 (학년·학교 등)</label>
              <input id="note" name="note" placeholder="고2 · ○○고" />
            </div>
            <div className="wide">
              <button className="btn" type="submit">등록</button>
            </div>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>학생 목록</h2>
            <span className="meta">{roster.length}명</span>
          </div>

          {roster.length === 0 ? (
            <p className="empty">아직 등록된 학생이 없습니다.</p>
          ) : (
            roster.map((s) => {
              const mine = myCourses(s.id);
              return (
                <div key={s.id} className="admin-row" style={{ opacity: s.active ? 1 : 0.5 }}>
                  <div className="admin-row-head">
                    <span className="avatar">{s.name.slice(0, 1)}</span>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <div className="lesson-title">{s.name}</div>
                      <div className="lesson-meta">
                        <span className="num">…{s.phone_last4}</span>
                        {s.note && (<><i className="dot" /><span>{s.note}</span></>)}
                        {s.parent_phone && (
                          <>
                            <i className="dot" />
                            <span className="num">학부모 {s.parent_phone}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <span className="cell c-done" style={{ minWidth: 68, letterSpacing: "0.08em" }}>
                      {s.access_code}
                    </span>
                    <span className={s.active ? "badge b-done" : "badge b-none"}>
                      {s.active ? "수강 중" : "종료"}
                    </span>
                    <div className="row-actions">
                      <form action={resetCode}>
                        <input type="hidden" name="id" value={s.id} />
                        <button className="ghost-btn" type="submit">코드 재발급</button>
                      </form>
                      <form action={toggleStudent}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="active" value={String(s.active)} />
                        <button className="ghost-btn" type="submit">
                          {s.active ? "수강 종료" : "다시 수강"}
                        </button>
                      </form>
                    </div>
                  </div>

                  <details>
                    <summary>
                      수강 강좌 ({mine.length})
                      {mine.length > 0 && (
                        <span className="tiny" style={{ marginLeft: 8 }}>
                          {mine.map((e: any) => titleOf.get(e.course_id)).filter(Boolean).join(", ")}
                        </span>
                      )}
                    </summary>

                    <div style={{ paddingTop: 10 }}>
                      {mine.map((e: any) => {
                        const left = daysLeft(e.expires_at);
                        return (
                          <div key={e.id} className="file-row">
                            <span>
                              {titleOf.get(e.course_id) ?? "삭제된 강좌"}
                              <span className="tiny" style={{ marginLeft: 8 }}>
                                {e.source === "payment" ? "결제" : "수동"} ·{" "}
                                {left == null ? "무기한" : left > 0 ? `${left}일 남음` : "만료"}
                              </span>
                            </span>
                            <form action={revokeCourse}>
                              <input type="hidden" name="student_id" value={s.id} />
                              <input type="hidden" name="course_id" value={e.course_id} />
                              <button className="ghost-btn danger" type="submit">수강 취소</button>
                            </form>
                          </div>
                        );
                      })}

                      <form action={grantCourse} className="inline-form">
                        <input type="hidden" name="student_id" value={s.id} />
                        <select name="course_id" required defaultValue="">
                          <option value="" disabled>강좌 고르기</option>
                          {courseList.map((c) => (
                            <option key={c.id} value={c.id}>{c.title}</option>
                          ))}
                        </select>
                        <input
                          name="period_days"
                          type="number"
                          min={1}
                          placeholder="기간(일)"
                          style={{ maxWidth: 110 }}
                        />
                        <button className="ghost-btn" type="submit">결제 없이 수강 열기</button>
                      </form>
                    </div>
                  </details>
                </div>
              );
            })
          )}

          <p className="legend" style={{ display: "block" }}>
            학생에게는 <b>이름 + 수강 코드</b>만 알려주면 됩니다. 코드가 유출된 것 같으면 재발급하세요.
            기존 1:1 수강생은 <b>결제 없이 수강 열기</b>로 강좌를 바로 열어 줄 수 있습니다.
          </p>
        </div>
      </div>
    </>
  );
}
