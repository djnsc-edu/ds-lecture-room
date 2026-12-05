import { notFound } from "next/navigation";
import { db, type Student } from "@/lib/supabase";
import { ACADEMY, COMPLETE_THRESHOLD, fmtDate, fmtDateTime } from "@/lib/config";
import { ATTENDANCE_LABEL, attendanceLine, studentReport, TASK_LABEL } from "@/lib/lms";

export const dynamic = "force-dynamic";
export const metadata = { title: "학습 현황", robots: { index: false, follow: false } };

const DONE = COMPLETE_THRESHOLD * 100;

/**
 * 학부모 열람 페이지 — 로그인 없이 링크(토큰)만으로 봅니다.
 * 선생님이 /admin/students 에서 링크를 만들어 카톡으로 보내 줍니다. 재발급하면 예전 링크는 죽습니다.
 * 학생 화면과 달리 여기서는 시청률을 보여 줍니다 — 학부모께 드리는 근거이기 때문입니다.
 */
export default async function ParentReport({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-z0-9]{16,40}$/.test(token)) notFound();

  const { data } = await db.from("students").select("*").eq("parent_token", token).maybeSingle();
  const student = (data ?? null) as Student | null;
  if (!student || !student.active) notFound();

  const { courses } = await studentReport(student);
  const now = new Date().toISOString();

  return (
    <div className="wrap stack narrow report">
      <div className="course">
        <div>
          <p className="when" style={{ marginBottom: 4 }}>{ACADEMY} 학습 현황</p>
          <h1>{student.name} 학생</h1>
          <p className="when">{student.note ? `${student.note} · ` : ""}{fmtDateTime(now)} 기준</p>
        </div>
        <div className="course-stat">
          <div className="big num">{courses.length}</div>
          <div className="lbl">수강 강좌</div>
        </div>
      </div>

      {courses.length === 0 ? (
        <div className="panel"><p className="empty">아직 수강 중인 강좌가 없습니다.</p></div>
      ) : (
        courses.map((r) => {
          const assigned = r.lectures.filter((l) => l.assigned);
          const done = assigned.filter((l) => l.pct >= DONE).length;
          return (
            <div key={r.course.id} className="panel">
              <div className="panel-head">
                <h2>{r.course.title}</h2>
                <span className="meta">{r.teacher ? `${r.teacher} 선생님` : ""}</span>
              </div>

              <div className="grade-sec">
                <h3>출석</h3>
                <p className="grade-line">{attendanceLine(r.attendance)}</p>
                {r.sessions.length > 0 && (
                  <div className="att-dots">
                    {r.sessions.map(({ session, status }) => (
                      <span key={session.id} className={`att-dot ${status ?? "none"}`} title={`${fmtDate(session.session_date)} ${status ? ATTENDANCE_LABEL[status] : ""}`}>
                        {session.session_no}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="grade-sec">
                <h3>수업 녹화 시청</h3>
                {assigned.length === 0 ? (
                  <p className="grade-line muted">배정된 녹화가 없습니다.</p>
                ) : (
                  <>
                    <p className="grade-line">{assigned.length}회차 중 {done}회차 시청 완료 ({DONE}% 이상 기준)</p>
                    <table className="grade-table">
                      <tbody>
                        {assigned.map(({ lecture, pct }) => (
                          <tr key={lecture.id}>
                            <td>{lecture.lesson_no}회차 · {lecture.title}</td>
                            <td className="muted">{fmtDate(lecture.lesson_date)}</td>
                            <td className="num right"><span className={`cell ${pct >= DONE ? "c-done" : pct > 0 ? "c-mid" : "c-none"}`}>{pct}%</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </div>

              <div className="grade-sec">
                <h3>시험</h3>
                {r.exams.length === 0 ? (
                  <p className="grade-line muted">아직 본 시험이 없습니다.</p>
                ) : (
                  <table className="grade-table">
                    <tbody>
                      {r.exams.map(({ exam, score, note }) => (
                        <tr key={exam.id}>
                          <td>{exam.title}</td>
                          <td className="muted">{exam.exam_date ? fmtDate(exam.exam_date) : ""}</td>
                          <td className="num right">{score == null ? <span className="muted">—</span> : <b>{score}</b>} / {exam.max_score}</td>
                          <td className="muted">{note ?? ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="grade-sec">
                <h3>과제</h3>
                {r.tasks.length === 0 ? (
                  <p className="grade-line muted">아직 내준 과제가 없습니다.</p>
                ) : (
                  <table className="grade-table">
                    <tbody>
                      {r.tasks.map(({ task, submission, state }) => (
                        <tr key={task.id}>
                          <td>{task.title}</td>
                          <td className="muted">{task.due_at ? `${fmtDate(task.due_at)}까지` : ""}</td>
                          <td className="num right">{state === "graded" ? <><b>{submission?.score}</b> / {task.max_score}</> : <span className="muted">{TASK_LABEL[state]}</span>}</td>
                          <td className="muted">{submission?.feedback ?? ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {r.quizzes.length > 0 && (
                <div className="grade-sec">
                  <h3>확인 문제</h3>
                  <table className="grade-table">
                    <tbody>
                      {r.quizzes.map(({ lecture, quiz, best }) => (
                        <tr key={quiz.id}>
                          <td>{lecture.lesson_no}회차 · {quiz.title}</td>
                          <td className="muted">통과 {quiz.pass_score}점</td>
                          <td className="num right">{best ? <b>{best.score}점</b> : <span className="muted">아직 안 풂</span>}</td>
                          <td>{best && <span className={`badge ${best.passed ? "b-done" : "b-mid"}`}>{best.passed ? "통과" : "미통과"}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })
      )}

      <p className="fineprint">이 페이지는 {ACADEMY}에서 학부모님께 드린 링크로만 열립니다. 링크를 다른 분과 공유하지 마세요.</p>
    </div>
  );
}
