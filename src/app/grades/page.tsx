import Link from "next/link";
import { redirect } from "next/navigation";
import SiteHeader from "../SiteHeader";
import { requireStudent } from "@/lib/student";
import { ATTENDANCE_LABEL, attendanceLine, studentReport, TASK_LABEL } from "@/lib/lms";
import { fmtDate, showAcademicFeatures } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "성적" };

/**
 * 내 성적표 — 강좌마다 출석 · 시험 · 과제 · 확인 문제.
 * 시청률은 여기 없습니다 (복습용 사이트라 학생에게는 보여 주지 않음).
 */
export default async function GradesPage() {
  if (!showAcademicFeatures) redirect("/my");
  const me = await requireStudent("/grades");
  const { courses } = await studentReport(me);

  return (
    <>
      <SiteHeader student={me} current="grades" />
      <div className="wrap stack narrow">
        <div className="page-head">
          <h1>성적</h1>
          <p>출석, 시험 점수, 과제 채점, 확인 문제 결과를 강좌별로 모았습니다.</p>
        </div>

        {courses.length === 0 ? (
          <div className="panel"><p className="empty">아직 수강 중인 강좌가 없습니다.</p></div>
        ) : (
          courses.map((r) => (
            <div key={r.course.id} id={`course-${r.course.id}`} className="panel">
              <div className="panel-head">
                <h2><Link href={`/courses/${r.course.slug}`}>{r.course.title}</Link></h2>
                <span className="meta">{r.teacher ? `${r.teacher} 선생님` : ""}</span>
              </div>

              <div className="grade-sec">
                <h3>출석</h3>
                <p className="grade-line">{attendanceLine(r.attendance)}</p>
                {r.sessions.length > 0 && (
                  <div className="att-dots">
                    {r.sessions.map(({ session, status }) => (
                      <span key={session.id} className={`att-dot ${status ?? "none"}`} title={`${session.session_no}회 ${fmtDate(session.session_date)} ${status ? ATTENDANCE_LABEL[status] : "미체크"}`}>
                        {session.session_no}
                      </span>
                    ))}
                  </div>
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
                          <td><Link href="/assignments" className="btn-link">{task.title}</Link></td>
                          <td className="muted">{task.due_at ? `${fmtDate(task.due_at)}까지` : ""}</td>
                          <td className="num right">
                            {state === "graded" ? <><b>{submission?.score}</b> / {task.max_score}</> : <span className="muted">{TASK_LABEL[state]}</span>}
                          </td>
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
                          <td><Link href={`/lecture/${lecture.id}`} className="btn-link">{lecture.lesson_no}회차 · {quiz.title}</Link></td>
                          <td className="muted">통과 {quiz.pass_score}점</td>
                          <td className="num right">{best ? <b>{best.score}점</b> : <span className="muted">아직 안 풂</span>}</td>
                          <td>{best && <span className={`badge ${best.passed ? "b-done" : "b-mid"}`}>{best.passed ? "통과" : "다시 도전"}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </>
  );
}
