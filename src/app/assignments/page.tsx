import Link from "next/link";
import { redirect } from "next/navigation";
import SiteHeader from "../SiteHeader";
import { submitTask } from "./actions";
import { requireStudent } from "@/lib/student";
import { studentReport, TASK_LABEL } from "@/lib/lms";
import { fmtBytes, fmtDateTime, showAcademicFeatures } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "과제" };

const ACCEPT = ".pdf,.png,.jpg,.jpeg,.gif,.webp,.hwp,.hwpx,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip";

/** 내 과제 — 수강 중인 강좌의 과제를 강좌별로. 여기서 바로 제출합니다. */
export default async function AssignmentsPage() {
  if (!showAcademicFeatures) redirect("/my");
  const me = await requireStudent("/assignments");
  const report = await studentReport(me);
  const courses = report.courses.filter((c) => c.tasks.length > 0);
  const openCount = report.courses.flatMap((c) => c.tasks).filter((t) => t.state === "open").length;

  return (
    <>
      <SiteHeader student={me} current="assignments" />
      <div className="wrap stack narrow">
        <div className="page-head">
          <h1>과제</h1>
          <p>{openCount ? `제출할 과제가 ${openCount}개 있습니다.` : "지금 제출할 과제가 없습니다."}</p>
        </div>

        {courses.length === 0 ? (
          <div className="panel"><p className="empty">아직 내준 과제가 없습니다.</p></div>
        ) : (
          courses.map(({ course, tasks }) => (
            <div key={course.id} className="panel">
              <div className="panel-head">
                <h2><Link href={`/courses/${course.slug}`}>{course.title}</Link></h2>
                <span className="meta">{tasks.length}개</span>
              </div>
              {tasks.map(({ task, submission, state }) => (
                <details key={task.id} id={`task-${task.id}`} className="task" open={state === "open" || state === "missed"}>
                  <summary className="task-head">
                    <span className="task-title">{task.title}</span>
                    <span className="task-meta">
                      {task.due_at && <span>{fmtDateTime(task.due_at)}까지</span>}
                      <span className={`badge ${state === "graded" ? "b-done" : state === "submitted" ? "b-mid" : state === "missed" ? "b-none" : "b-new"}`}>
                        {state === "graded" && submission?.score != null ? `${submission.score} / ${task.max_score}점` : TASK_LABEL[state]}
                      </span>
                    </span>
                  </summary>
                  <div className="task-body">
                    {task.body && <p className="prose">{task.body}</p>}

                    {submission && (
                      <div className="qna-item" style={{ padding: "12px 0 0", borderTop: "1px solid var(--line)", marginTop: 12 }}>
                        <div className="qna-head">
                          <b className="qna-who">내 제출</b>
                          <span className="qna-when">{fmtDateTime(submission.submitted_at)}</span>
                        </div>
                        {submission.body && <p className="qna-q">{submission.body}</p>}
                        {submission.storage_path && (
                          <p style={{ marginTop: 6 }}>
                            <a href={`/api/submissions/${submission.id}`} target="_blank" rel="noreferrer" className="btn-link">
                              📎 {submission.file_name}{submission.size_bytes ? ` (${fmtBytes(submission.size_bytes)})` : ""}
                            </a>
                          </p>
                        )}
                        {submission.graded_at && (
                          <p className="qna-a">
                            <b className="qna-a-who">선생님 · {submission.score} / {task.max_score}점</b>
                            {submission.feedback || "잘했습니다."}
                          </p>
                        )}
                      </div>
                    )}

                    {state !== "graded" && (
                      <form action={submitTask} className="ask-form" style={{ padding: "12px 0 0" }}>
                        <input type="hidden" name="task_id" value={task.id} />
                        <textarea name="body" rows={3} placeholder={submission ? "다시 제출하면 이전 내용을 덮어씁니다." : "답이나 풀이를 적어 주세요. 파일만 올려도 됩니다."} defaultValue="" />
                        <div className="ask-opts">
                          {task.allow_file && <input type="file" name="file" accept={ACCEPT} style={{ flex: 1, minWidth: 200, fontSize: 14 }} />}
                          <button className="btn" type="submit">{submission ? "다시 제출" : "제출"}</button>
                        </div>
                        {state === "missed" && <p className="ask-hint">기한이 지났지만 제출은 됩니다. 선생님이 확인합니다.</p>}
                      </form>
                    )}
                  </div>
                </details>
              ))}
            </div>
          ))
        )}
      </div>
    </>
  );
}
