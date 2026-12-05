import Nav from "../Nav";
import { headers } from "next/headers";
import {
  importStudents,
  resetParentToken,
  addStudent,
  toggleStudent,
  setStudentType,
  resetCode,
  grantCourse,
  revokeCourse,
} from "../actions";
import { db, pageAll, type Course, type Student } from "@/lib/supabase";
import { daysLeft } from "@/lib/config";
import { adminScope, courseInScope, requireAdmin, visibleStudentIds } from "@/lib/teacher";

export const dynamic = "force-dynamic";

export default async function StudentsPage() {
  const admin = await requireAdmin();
  const scope = await adminScope(admin);
  const visible = await visibleStudentIds(scope);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"}`;

  const [students, { data: courses }, enrollmentRows] = await Promise.all([
    pageAll<Student>(() => db.from("students").select("*").order("active", { ascending: false }).order("name")),
    db.from("courses").select("*").order("created_at", { ascending: false }),
    pageAll<any>(() => db.from("enrollments").select("*")),
  ]);
  const enrollments = enrollmentRows;

  // 선생님은 자기 강좌 학생(+ 아직 아무 데도 안 들어간 학생)과 자기 강좌만 봅니다.
  const roster = students.filter((s) => !visible || visible.has(s.id));
  const courseList = ((courses ?? []) as Course[]).filter((c) => courseInScope(scope, c.id));
  const titleOf = new Map(courseList.map((c) => [c.id, c.title]));

  const myCourses = (sid: string) =>
    ((enrollments ?? []) as any[]).filter(
      (e) => e.student_id === sid && e.status === "active" && courseInScope(scope, e.course_id)
    );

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
          <details style={{ padding: "0 18px 16px" }}>
            <summary>여러 명 한 번에 등록 (엑셀에서 붙여넣기)</summary>
            <form action={importStudents} className="ask-form" style={{ padding: "10px 0 0" }}>
              <textarea name="text" rows={6} placeholder={"이름\t연락처\t학부모연락처\t메모\n김서현\t010-1234-5678\t010-9876-5432\t고2 · 대전여고\n박준호\t010-2222-3333"} />
              <div className="ask-opts">
                <span className="ask-hint">한 줄에 한 명. 탭이나 쉼표로 구분. 연락처가 같은 학생은 건너뜁니다. 코드는 자동 발급.</span>
                <button className="btn" type="submit">일괄 등록</button>
              </div>
            </form>
          </details>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>학생 목록</h2>
            <span className="meta">{roster.length}명 · <a href="/api/export?type=students" className="btn-link">명단 CSV ↓</a></span>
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
                    <span className={s.student_type === "online" ? "badge b-new" : "badge b-none"}>
                      {s.student_type === "online" ? "온라인" : "현강생"}
                    </span>
                    <span className={s.active ? "badge b-done" : "badge b-none"}>
                      {s.active ? "수강 중" : "종료"}
                    </span>
                    <div className="row-actions">
                      <form action={setStudentType}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="type" value={s.student_type === "online" ? "live" : "online"} />
                        <button className="ghost-btn" type="submit">
                          {s.student_type === "online" ? "현강생으로" : "온라인으로"}
                        </button>
                      </form>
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
                    <summary>학부모 열람 링크 {s.parent_token ? <span className="tiny" style={{ marginLeft: 6 }}>발급됨</span> : <span className="tiny" style={{ marginLeft: 6 }}>아직 없음</span>}</summary>
                    <div style={{ paddingTop: 10 }}>
                      {s.parent_token ? (
                        <p className="tiny" style={{ marginBottom: 8 }}>
                          <code style={{ userSelect: "all", fontSize: 13 }}>{origin}/report/{s.parent_token}</code>
                          <br />이 링크를 어머님께 카톡으로 보내 드리면 로그인 없이 출석·성적·시청 현황을 볼 수 있습니다.
                        </p>
                      ) : (
                        <p className="tiny" style={{ marginBottom: 8 }}>링크를 만들면 학부모가 로그인 없이 자녀의 출석·성적·시청 현황을 볼 수 있습니다.</p>
                      )}
                      <form action={resetParentToken}>
                        <input type="hidden" name="id" value={s.id} />
                        <button className="ghost-btn" type="submit">{s.parent_token ? "링크 재발급 (예전 링크는 끊김)" : "링크 만들기"}</button>
                      </form>
                    </div>
                  </details>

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
                        <button className="ghost-btn" type="submit">수강 열기</button>
                      </form>
                    </div>
                  </details>
                </div>
              );
            })
          )}

          <p className="legend" style={{ display: "block" }}>
            학생에게는 <b>이름 + 수강 코드</b>만 알려주면 됩니다. 코드가 유출된 것 같으면 재발급하세요.
            <b>수강 열기</b>로 강좌를 열면 그 강좌의 모든 회차가 학생에게 배정됩니다. 회차 하나씩만 열려면 영상 메뉴에서 배정하세요.
          </p>
        </div>
      </div>
    </>
  );
}
