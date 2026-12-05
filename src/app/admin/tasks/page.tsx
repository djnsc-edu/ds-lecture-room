import Nav from "../Nav";
import CoursePicker from "../CoursePicker";
import { addTask, deleteTask, gradeSubmission } from "../actions";
import { adminScope, requireAdmin, scopedCourses } from "@/lib/teacher";
import { courseRoster, taskState, TASK_LABEL } from "@/lib/lms";
import { db, type Lecture, type Task, type TaskSubmission } from "@/lib/supabase";
import { fmtBytes, fmtDateTime } from "@/lib/config";

export const dynamic = "force-dynamic";

/** 과제 출제와 채점 — 강좌를 고르고, 과제마다 제출물을 보고 점수·피드백을 남깁니다. */
export default async function TasksPage({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const admin = await requireAdmin();
  const scope = await adminScope(admin);
  const courses = await scopedCourses(scope);
  const { course: param } = await searchParams;
  const selected = courses.find((c) => c.id === param) ?? courses[0] ?? null;

  if (!selected) {
    return (
      <>
        <Nav current="tasks" />
        <div className="wrap stack"><div className="panel"><p className="empty">먼저 강좌를 만들어 주세요.</p></div></div>
      </>
    );
  }

  const [roster, { data: tasks }, { data: lectures }] = await Promise.all([
    courseRoster(selected.id),
    db.from("tasks").select("*").eq("course_id", selected.id).order("created_at", { ascending: false }),
    db.from("lectures").select("id, lesson_no, title").eq("course_id", selected.id).order("lesson_no"),
  ]);
  const list = (tasks ?? []) as Task[];
  const lectureList = (lectures ?? []) as Pick<Lecture, "id" | "lesson_no" | "title">[];
  const { data: subs } = list.length
    ? await db.from("task_submissions").select("*").in("task_id", list.map((t) => t.id))
    : { data: [] };
  const subRows = (subs ?? []) as TaskSubmission[];
  const nameOf = new Map(roster.map((s) => [s.id, s.name]));
  const waitingTotal = subRows.filter((s) => !s.graded_at).length;

  return (
    <>
      <Nav current="tasks" />
      <div className="wrap stack">
        <CoursePicker base="/admin/tasks" courses={courses} selected={selected.id} />

        <div className="panel">
          <div className="panel-head">
            <h2>{selected.title} · 과제 내기</h2>
            <span className="meta">채점 대기 {waitingTotal}건</span>
          </div>
          <form action={addTask} className="form">
            <input type="hidden" name="course_id" value={selected.id} />
            <div className="field wide">
              <label>과제 이름</label>
              <input name="title" placeholder="지수함수 그래프 그리기 10문제" required />
            </div>
            <div className="field wide">
              <label>설명</label>
              <textarea name="body" rows={3} placeholder="교재 42~43쪽. 풀이 과정을 사진으로 찍어 올리거나 답만 적어도 됩니다." />
            </div>
            <div className="field">
              <label>마감</label>
              <input name="due_at" type="datetime-local" />
            </div>
            <div className="field">
              <label>만점</label>
              <input name="max_score" type="number" min={1} defaultValue={100} />
            </div>
            <div className="field">
              <label>관련 회차 (선택)</label>
              <select name="lecture_id" defaultValue="">
                <option value="">없음</option>
                {lectureList.map((l) => <option key={l.id} value={l.id}>{l.lesson_no}회차 · {l.title}</option>)}
              </select>
            </div>
            <div className="field">
              <label>파일 제출</label>
              <select name="allow_file" defaultValue="on">
                <option value="on">허용 (사진·PDF 등)</option>
                <option value="off">글로만</option>
              </select>
            </div>
            <div className="wide"><button className="btn" type="submit">과제 내기</button></div>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>과제 목록 · 채점</h2>
            <span className="meta">{list.length}개 · <a href={`/api/export?type=scores&course=${selected.id}`} className="btn-link">성적 CSV ↓</a></span>
          </div>
          {list.length === 0 ? (
            <p className="empty">아직 낸 과제가 없습니다.</p>
          ) : (
            list.map((t) => {
              const mine = subRows.filter((s) => s.task_id === t.id);
              const graded = mine.filter((s) => s.graded_at).length;
              const notYet = roster.filter((st) => !mine.some((s) => s.student_id === st.id));
              return (
                <details key={t.id} className="admin-row" open={mine.some((s) => !s.graded_at)}>
                  <summary className="admin-row-head" style={{ cursor: "pointer", listStyle: "none" }}>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div className="lesson-title">{t.title}</div>
                      <div className="lesson-meta">
                        {t.due_at && <span>{fmtDateTime(t.due_at)}까지</span>}
                        <i className="dot" />
                        <span className="num">만점 {t.max_score}</span>
                        {t.lecture_id && (<><i className="dot" /><span>{lectureList.find((l) => l.id === t.lecture_id)?.title ?? ""}</span></>)}
                      </div>
                    </div>
                    <span className={`badge ${mine.length - graded > 0 ? "b-mid" : "b-done"} num`}>제출 {mine.length}/{roster.length} · 채점 {graded}</span>
                  </summary>

                  {t.body && <p className="prose" style={{ padding: "10px 0 4px", fontSize: 15 }}>{t.body}</p>}

                  {mine.length === 0 ? (
                    <p className="tiny" style={{ padding: "10px 0" }}>아직 제출한 학생이 없습니다.</p>
                  ) : (
                    mine
                      .sort((a, b) => (a.graded_at ? 1 : 0) - (b.graded_at ? 1 : 0) || a.submitted_at.localeCompare(b.submitted_at))
                      .map((s) => (
                        <div key={s.id} className="qna-item" style={{ padding: "12px 0" }}>
                          <div className="qna-head">
                            <b className="qna-who">{nameOf.get(s.student_id) ?? "수강생 아님"}</b>
                            <span className="qna-when">{fmtDateTime(s.submitted_at)}</span>
                            {t.due_at && s.submitted_at > t.due_at && <span className="qna-lock">기한 후 제출</span>}
                            {s.graded_at ? <span className="badge b-done num">{s.score} / {t.max_score}</span> : <span className="badge b-mid">채점 대기</span>}
                          </div>
                          {s.body && <p className="qna-q">{s.body}</p>}
                          {s.storage_path && (
                            <p style={{ marginTop: 6 }}>
                              <a href={`/api/submissions/${s.id}`} target="_blank" rel="noreferrer" className="btn-link">
                                📎 {s.file_name}{s.size_bytes ? ` (${fmtBytes(s.size_bytes)})` : ""}
                              </a>
                            </p>
                          )}
                          <form action={gradeSubmission} className="inline-form" style={{ paddingTop: 8 }}>
                            <input type="hidden" name="id" value={s.id} />
                            <input name="score" type="number" min={0} max={t.max_score} defaultValue={s.score ?? ""} placeholder={`점수 (0~${t.max_score})`} style={{ maxWidth: 140 }} />
                            <input name="feedback" defaultValue={s.feedback ?? ""} placeholder="피드백 (학생에게 보임)" />
                            <button className="ghost-btn" type="submit">{s.graded_at ? "다시 저장" : "채점"}</button>
                          </form>
                          {s.graded_at && <p className="tiny" style={{ marginTop: 4 }}>점수를 비우고 저장하면 채점이 취소되고 학생이 다시 제출할 수 있습니다.</p>}
                        </div>
                      ))
                  )}

                  {notYet.length > 0 && (
                    <p className="tiny" style={{ padding: "8px 0" }}>
                      미제출: {notYet.map((st) => st.name).join(", ")}
                      {" · "}{TASK_LABEL[taskState(t, null)]}
                    </p>
                  )}

                  <form action={deleteTask} style={{ padding: "6px 0 0" }}>
                    <input type="hidden" name="id" value={t.id} />
                    <button className="ghost-btn danger" type="submit">과제 삭제 (제출물도 지워짐)</button>
                  </form>
                </details>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
