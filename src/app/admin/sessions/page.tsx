import Nav from "../Nav";
import CoursePicker from "../CoursePicker";
import { addSession, deleteSession, generateSessions, saveAttendance, updateSession } from "../actions";
import { adminScope, requireAdmin, scopedCourses } from "@/lib/teacher";
import { courseRoster, ATTENDANCE_LABEL, ATTENDANCE_ORDER } from "@/lib/lms";
import { db, type Attendance, type Session } from "@/lib/supabase";
import { fmtDate } from "@/lib/config";
import { daysOf } from "@/lib/catalog";

export const dynamic = "force-dynamic";

/** 수업 일정과 출석 — 강좌를 고르고, 수업마다 학생 출석을 체크합니다. */
export default async function SessionsPage({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const admin = await requireAdmin();
  const scope = await adminScope(admin);
  const courses = await scopedCourses(scope);
  const { course: param } = await searchParams;
  const selected = courses.find((c) => c.id === param) ?? courses[0] ?? null;

  if (!selected) {
    return (
      <>
        <Nav current="sessions" />
        <div className="wrap stack"><div className="panel"><p className="empty">먼저 강좌를 만들어 주세요.</p></div></div>
      </>
    );
  }

  const [roster, { data: sessions }] = await Promise.all([
    courseRoster(selected.id),
    db.from("sessions").select("*").eq("course_id", selected.id).order("session_date", { ascending: false }).order("session_no", { ascending: false }),
  ]);
  const list = (sessions ?? []) as Session[];
  const { data: att } = list.length
    ? await db.from("attendance").select("*").in("session_id", list.map((s) => s.id))
    : { data: [] };
  const attRows = (att ?? []) as Attendance[];
  const attOf = (sid: string, stu: string) => attRows.find((a) => a.session_id === sid && a.student_id === stu);

  const today = new Date().toISOString().slice(0, 10);
  const [defStart, defEnd] = (selected.time_text ?? "").split("~").map((t) => t.trim());

  return (
    <>
      <Nav current="sessions" />
      <div className="wrap stack">
        <CoursePicker base="/admin/sessions" courses={courses} selected={selected.id} />

        <div className="panel">
          <div className="panel-head">
            <h2>{selected.title} · 수업 추가</h2>
            <span className="meta">수강생 {roster.length}명 · 수업 {list.length}회</span>
          </div>
          <form action={addSession} className="form">
            <input type="hidden" name="course_id" value={selected.id} />
            <div className="field">
              <label>날짜</label>
              <input name="session_date" type="date" defaultValue={today} required />
            </div>
            <div className="field">
              <label>시작</label>
              <input name="start_time" placeholder="19:00" defaultValue={defStart ?? ""} />
            </div>
            <div className="field">
              <label>끝</label>
              <input name="end_time" placeholder="22:00" defaultValue={defEnd ?? ""} />
            </div>
            <div className="field">
              <label>강의실</label>
              <input name="room" defaultValue={selected.room ?? ""} />
            </div>
            <div className="field wide">
              <label>수업 내용 (선택)</label>
              <input name="topic" placeholder="로그의 정의와 성질" />
            </div>
            <div className="field wide">
              <label>온라인 접속 링크 (선택)</label>
              <input name="zoom_url" placeholder="https://zoom.us/j/…" />
            </div>
            <div className="wide" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <button className="btn" type="submit">수업 추가</button>
            </div>
          </form>
          {daysOf(selected).length > 0 && (
            <form action={generateSessions} className="inline-form" style={{ padding: "0 18px 16px" }}>
              <input type="hidden" name="course_id" value={selected.id} />
              <span style={{ alignSelf: "center", fontSize: 14.5, color: "var(--muted)" }}>
                강좌 시간표({daysOf(selected).join("·")} {selected.time_text ?? ""})대로
              </span>
              <input name="weeks" type="number" min={1} max={26} defaultValue={4} style={{ maxWidth: 80 }} />
              <span style={{ alignSelf: "center", fontSize: 14.5, color: "var(--muted)" }}>주치 수업 한 번에 만들기</span>
              <button className="ghost-btn" type="submit">생성</button>
            </form>
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>수업 목록 · 출석</h2>
            <span className="meta">
              최근 수업이 위 ·{" "}
              <a href={`/api/export?type=attendance&course=${selected.id}`} className="btn-link">출석부 CSV ↓</a>
            </span>
          </div>
          {list.length === 0 ? (
            <p className="empty">아직 수업이 없습니다.</p>
          ) : (
            list.map((s) => {
              const marked = attRows.filter((a) => a.session_id === s.id);
              const counts = Object.fromEntries(ATTENDANCE_ORDER.map((k) => [k, marked.filter((a) => a.status === k).length]));
              const isPast = s.session_date <= today;
              return (
                <details key={s.id} className="admin-row" open={s.session_date === today}>
                  <summary className="admin-row-head" style={{ cursor: "pointer", listStyle: "none" }}>
                    <span className="lesson-no num" style={{ minWidth: 44 }}>{s.session_no}</span>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div className="lesson-title">{s.topic || `${s.session_no}회 수업`}</div>
                      <div className="lesson-meta">
                        <span>{fmtDate(s.session_date)}</span>
                        {s.start_time && (<><i className="dot" /><span className="num">{s.start_time}{s.end_time ? `~${s.end_time}` : ""}</span></>)}
                        {s.room && (<><i className="dot" /><span>{s.room}</span></>)}
                        {s.zoom_url && (<><i className="dot" /><span>온라인</span></>)}
                      </div>
                    </div>
                    {s.session_date === today && <span className="badge b-new">오늘</span>}
                    {isPast ? (
                      marked.length === 0 ? (
                        <span className="badge b-none">출석 미체크</span>
                      ) : (
                        <span className="badge b-done num">
                          출석 {counts.present}{counts.late ? ` · 지각 ${counts.late}` : ""}{counts.absent ? ` · 결석 ${counts.absent}` : ""}{counts.excused ? ` · 공결 ${counts.excused}` : ""}
                        </span>
                      )
                    ) : (
                      <span className="badge b-mid">예정</span>
                    )}
                  </summary>

                  <form action={saveAttendance} style={{ marginTop: 12 }}>
                    <input type="hidden" name="session_id" value={s.id} />
                    {roster.length === 0 ? (
                      <p className="tiny">이 강좌를 수강 중인 학생이 없습니다. 학생 메뉴에서 수강을 열어 주세요.</p>
                    ) : (
                      <table className="roster">
                        <thead>
                          <tr><th>학생</th><th>출석</th><th>메모</th></tr>
                        </thead>
                        <tbody>
                          {roster.map((st) => {
                            const a = attOf(s.id, st.id);
                            return (
                              <tr key={st.id}>
                                <td className="who">{st.name}</td>
                                <td>
                                  <div className="att-pick">
                                    <label className={`att-opt none${!a ? " on" : ""}`}><input type="radio" name={`status_${st.id}`} value="" defaultChecked={!a} />미체크</label>
                                    {ATTENDANCE_ORDER.map((k) => (
                                      <label key={k} className={`att-opt ${k}${a?.status === k ? " on" : ""}`}>
                                        <input type="radio" name={`status_${st.id}`} value={k} defaultChecked={a?.status === k} />
                                        {ATTENDANCE_LABEL[k]}
                                      </label>
                                    ))}
                                  </div>
                                </td>
                                <td><input name={`note_${st.id}`} defaultValue={a?.note ?? ""} placeholder="사유 등" className="cell-input" /></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                    <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
                      <button className="btn" type="submit">출석 저장</button>
                      <span className="tiny">저장하면 학생 성적표와 학부모 열람 페이지에 바로 반영됩니다.</span>
                    </div>
                  </form>

                  <details style={{ marginTop: 10 }}>
                    <summary>수업 정보 고치기 · 삭제</summary>
                    <form action={updateSession} className="form" style={{ padding: "10px 0 0" }}>
                      <input type="hidden" name="id" value={s.id} />
                      <div className="field"><label>회차</label><input name="session_no" type="number" min={1} defaultValue={s.session_no} /></div>
                      <div className="field"><label>날짜</label><input name="session_date" type="date" defaultValue={s.session_date} /></div>
                      <div className="field"><label>시작</label><input name="start_time" defaultValue={s.start_time ?? ""} /></div>
                      <div className="field"><label>끝</label><input name="end_time" defaultValue={s.end_time ?? ""} /></div>
                      <div className="field"><label>강의실</label><input name="room" defaultValue={s.room ?? ""} /></div>
                      <div className="field wide"><label>수업 내용</label><input name="topic" defaultValue={s.topic ?? ""} /></div>
                      <div className="field wide"><label>온라인 링크</label><input name="zoom_url" defaultValue={s.zoom_url ?? ""} /></div>
                      <div className="wide"><button className="ghost-btn" type="submit">저장</button></div>
                    </form>
                    <form action={deleteSession} style={{ padding: "6px 0 0" }}>
                      <input type="hidden" name="id" value={s.id} />
                      <button className="ghost-btn danger" type="submit">이 수업 삭제 (출석 기록도 지워짐)</button>
                    </form>
                  </details>
                </details>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
