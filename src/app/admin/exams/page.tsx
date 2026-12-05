import Link from "next/link";
import Nav from "../Nav";
import CoursePicker from "../CoursePicker";
import { addExam, deleteExam, saveScores } from "../actions";
import { adminScope, requireAdmin, scopedCourses } from "@/lib/teacher";
import { courseRoster } from "@/lib/lms";
import { db, pageAll, type Exam, type ExamScore, type Lecture, type Quiz, type QuizAttempt } from "@/lib/supabase";
import { fmtDate } from "@/lib/config";

export const dynamic = "force-dynamic";

/** 시험 점수 입력과 확인 문제 결과 — 강좌 단위. */
export default async function ExamsPage({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const admin = await requireAdmin();
  const scope = await adminScope(admin);
  const courses = await scopedCourses(scope);
  const { course: param } = await searchParams;
  const selected = courses.find((c) => c.id === param) ?? courses[0] ?? null;

  if (!selected) {
    return (
      <>
        <Nav current="exams" />
        <div className="wrap stack"><div className="panel"><p className="empty">먼저 강좌를 만들어 주세요.</p></div></div>
      </>
    );
  }

  const [roster, { data: exams }, { data: lectures }] = await Promise.all([
    courseRoster(selected.id),
    db.from("exams").select("*").eq("course_id", selected.id).order("exam_date", { ascending: false }),
    db.from("lectures").select("id, lesson_no, title").eq("course_id", selected.id).order("lesson_no"),
  ]);
  const examList = (exams ?? []) as Exam[];
  const lectureList = (lectures ?? []) as Pick<Lecture, "id" | "lesson_no" | "title">[];
  const rosterIds = roster.map((s) => s.id);

  const [scoreRows, { data: quizzes }] = await Promise.all([
    examList.length && rosterIds.length
      ? pageAll<ExamScore>(() => db.from("exam_scores").select("*").in("exam_id", examList.map((e) => e.id)))
      : Promise.resolve([] as ExamScore[]),
    lectureList.length ? db.from("quizzes").select("*").in("lecture_id", lectureList.map((l) => l.id)) : Promise.resolve({ data: [] }),
  ]);
  const quizList = (quizzes ?? []) as Quiz[];
  const attempts = quizList.length && rosterIds.length
    ? await pageAll<QuizAttempt>(() => db.from("quiz_attempts").select("*").in("quiz_id", quizList.map((q) => q.id)).in("student_id", rosterIds))
    : [];
  const scoreOf = (examId: string, sid: string) => scoreRows.find((s) => s.exam_id === examId && s.student_id === sid);
  const bestOf = (quizId: string, sid: string) => attempts.filter((a) => a.quiz_id === quizId && a.student_id === sid).sort((a, b) => b.score - a.score)[0];

  return (
    <>
      <Nav current="exams" />
      <div className="wrap stack">
        <CoursePicker base="/admin/exams" courses={courses} selected={selected.id} />

        <div className="panel">
          <div className="panel-head">
            <h2>{selected.title} · 시험 추가</h2>
            <span className="meta">수강생 {roster.length}명</span>
          </div>
          <form action={addExam} className="form">
            <input type="hidden" name="course_id" value={selected.id} />
            <div className="field wide"><label>시험 이름</label><input name="title" placeholder="지수 단원 평가" required /></div>
            <div className="field"><label>시험일</label><input name="exam_date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} /></div>
            <div className="field"><label>만점</label><input name="max_score" type="number" min={1} defaultValue={100} /></div>
            <div className="wide"><button className="btn" type="submit">시험 추가</button></div>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>시험 점수</h2>
            <span className="meta">{examList.length}개 · <a href={`/api/export?type=scores&course=${selected.id}`} className="btn-link">성적 CSV ↓</a></span>
          </div>
          {examList.length === 0 ? (
            <p className="empty">아직 등록한 시험이 없습니다.</p>
          ) : (
            examList.map((e) => {
              const entered = roster.filter((s) => scoreOf(e.id, s.id));
              const avg = entered.length ? Math.round(entered.reduce((sum, s) => sum + Number(scoreOf(e.id, s.id)!.score), 0) / entered.length) : null;
              return (
                <details key={e.id} className="admin-row" open={entered.length < roster.length}>
                  <summary className="admin-row-head" style={{ cursor: "pointer", listStyle: "none" }}>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div className="lesson-title">{e.title}</div>
                      <div className="lesson-meta">
                        {e.exam_date && <span>{fmtDate(e.exam_date)}</span>}
                        <i className="dot" />
                        <span className="num">만점 {e.max_score}</span>
                      </div>
                    </div>
                    <span className={`badge ${entered.length === roster.length && roster.length ? "b-done" : "b-mid"} num`}>입력 {entered.length}/{roster.length}{avg != null ? ` · 평균 ${avg}` : ""}</span>
                  </summary>
                  <form action={saveScores} style={{ marginTop: 12 }}>
                    <input type="hidden" name="exam_id" value={e.id} />
                    {roster.length === 0 ? (
                      <p className="tiny">이 강좌를 수강 중인 학생이 없습니다.</p>
                    ) : (
                      <table className="roster">
                        <thead><tr><th>학생</th><th>점수</th><th>메모</th></tr></thead>
                        <tbody>
                          {roster.map((st) => {
                            const sc = scoreOf(e.id, st.id);
                            return (
                              <tr key={st.id}>
                                <td className="who">{st.name}</td>
                                <td><input name={`score_${st.id}`} inputMode="decimal" defaultValue={sc?.score ?? ""} placeholder={`0~${e.max_score}`} className="cell-input num" style={{ maxWidth: 110 }} /></td>
                                <td><input name={`note_${st.id}`} defaultValue={sc?.note ?? ""} placeholder="서술형 실수 등" className="cell-input" /></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                    <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
                      <button className="btn" type="submit">점수 저장</button>
                      <span className="tiny">비워 두면 기록이 지워집니다.</span>
                    </div>
                  </form>
                  <form action={deleteExam} style={{ padding: "8px 0 0" }}>
                    <input type="hidden" name="id" value={e.id} />
                    <button className="ghost-btn danger" type="submit">시험 삭제 (점수도 지워짐)</button>
                  </form>
                </details>
              );
            })
          )}
        </div>

        {quizList.length > 0 && (
          <div className="panel">
            <div className="panel-head">
              <h2>확인 문제 결과</h2>
              <span className="meta">회차별 최고 점수 · 출제는 <Link href="/admin/lectures" className="btn-link">영상 메뉴</Link></span>
            </div>
            <div className="scroll">
              <table className="matrix">
                <thead>
                  <tr>
                    <th scope="col">학생</th>
                    {quizList.map((q) => {
                      const l = lectureList.find((x) => x.id === q.lecture_id);
                      return <th key={q.id} scope="col">{l ? `${l.lesson_no}회차` : q.title}<br />통과 {q.pass_score}</th>;
                    })}
                  </tr>
                </thead>
                <tbody>
                  {roster.map((st) => (
                    <tr key={st.id}>
                      <td className="who">{st.name}</td>
                      {quizList.map((q) => {
                        const b = bestOf(q.id, st.id);
                        return (
                          <td key={q.id}>
                            {b ? <span className={`cell ${b.passed ? "c-done" : "c-mid"}`}>{b.score}</span> : <span className="cell c-na">—</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
