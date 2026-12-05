import Link from "next/link";
import SiteHeader from "./SiteHeader";
import CourseCard from "./CourseCard";
import { requireStudent } from "@/lib/student";
import { db } from "@/lib/supabase";
import { daysLeft, fmtDate, fmtDateTime } from "@/lib/config";
import { sortByCategory } from "@/lib/catalog";
import { ATTENDANCE_LABEL, studentReport, TASK_LABEL } from "@/lib/lms";

export const dynamic = "force-dynamic";

/**
 * 학생 강의실.
 *   위: 오늘·다가오는 수업 / 제출할 과제 / 최근 성적 — 누르면 각 상세 화면의 그 항목으로
 *   아래: 수강 중인 강좌 카드 — 누르면 회차 목록·자료실
 * 복습용 사이트라 시청률은 여기에도 없습니다.
 */
export default async function StudentHome() {
  const me = await requireStudent();

  const [{ courses }, enrollRes, noticeRes] = await Promise.all([
    studentReport(me),
    db.from("enrollments").select("course_id, expires_at").eq("student_id", me.id).eq("status", "active"),
    db.from("notices").select("*").order("created_at", { ascending: false }).limit(3),
  ]);
  const enrollments = (enrollRes.data ?? []) as { course_id: string; expires_at: string | null }[];
  const enrolledIds = new Set(enrollments.map((e) => e.course_id));
  const expiryOf = new Map(enrollments.map((e) => [e.course_id, e.expires_at]));
  const notices = (noticeRes.data ?? []) as { id: string; title: string; created_at: string }[];

  const today = new Date().toISOString().slice(0, 10);
  const sorted = sortByCategory(courses.map((r) => r.course)).map((c) => courses.find((r) => r.course.id === c.id)!);

  // 다가오는 수업 (오늘 포함) 3개
  const upcoming = courses
    .flatMap((r) => r.sessions.map((s) => ({ ...s, course: r.course })))
    .filter((s) => s.session.session_date >= today)
    .sort((a, b) => a.session.session_date.localeCompare(b.session.session_date) || (a.session.start_time ?? "").localeCompare(b.session.start_time ?? ""))
    .slice(0, 3);
  // 최근 출석 (지난 수업 3개)
  const recentAtt = courses
    .flatMap((r) => r.sessions.map((s) => ({ ...s, course: r.course })))
    .filter((s) => s.session.session_date < today)
    .sort((a, b) => b.session.session_date.localeCompare(a.session.session_date))
    .slice(0, 3);

  // 과제: 제출할 것 먼저(마감 임박순), 그다음 제출함·채점 완료
  const tasks = courses
    .flatMap((r) => r.tasks.map((t) => ({ ...t, course: r.course })))
    .sort((a, b) => {
      const rank = { open: 0, missed: 1, submitted: 2, graded: 3 };
      if (rank[a.state] !== rank[b.state]) return rank[a.state] - rank[b.state];
      return (a.task.due_at ?? "9") < (b.task.due_at ?? "9") ? -1 : 1;
    });
  const openCount = tasks.filter((t) => t.state === "open").length;

  // 최근 성적: 시험 점수 + 채점된 과제, 최신순 4개
  const recentGrades = [
    ...courses.flatMap((r) => r.exams.filter((e) => e.score != null).map((e) => ({
      key: `e-${e.exam.id}`, course: r.course, kind: "시험", title: e.exam.title, when: e.exam.exam_date ?? e.exam.created_at.slice(0, 10), score: e.score!, max: e.exam.max_score,
    }))),
    ...courses.flatMap((r) => r.tasks.filter((t) => t.state === "graded").map((t) => ({
      key: `t-${t.task.id}`, course: r.course, kind: "과제", title: t.task.title, when: (t.submission!.graded_at ?? "").slice(0, 10), score: t.submission!.score!, max: t.task.max_score,
    }))),
  ].sort((a, b) => b.when.localeCompare(a.when)).slice(0, 4);

  return (
    <>
      <SiteHeader student={me} current="home" />

      <div className="wrap stack">
        <div className="course">
          <div>
            <h1>{me.name} 학생 강의실</h1>
            <p className="when">
              {me.note ? `${me.note} · ` : ""}수업 녹화본은 수업 다음 날 올라갑니다
            </p>
          </div>
          <div className="course-stat">
            <div className="big num">{courses.length}</div>
            <div className="lbl">수강 중인 강좌</div>
          </div>
        </div>

        {notices.length > 0 && (
          <div className="notice-strip">
            <span className="badge b-new">공지</span>
            <Link href="/notices">{notices[0].title}</Link>
            <span className="meta">{fmtDate(notices[0].created_at)}</span>
          </div>
        )}

        {/* 요약 세 칸 --------------------------------------------------- */}
        <div className="home-grid">
          {/* 일정 */}
          <div className="panel">
            <div className="panel-head">
              <h2>수업 일정</h2>
              <Link href="/grades" className="btn-link">출석 보기 →</Link>
            </div>
            {upcoming.length === 0 ? (
              <p className="empty" style={{ padding: 18 }}>예정된 수업이 없습니다.</p>
            ) : (
              upcoming.map(({ session: s, course }) => (
                <Link key={s.id} href={`/courses/${course.slug}`} className="home-row">
                  <span className={`home-date num${s.session_date === today ? " today" : ""}`}>
                    {s.session_date === today ? "오늘" : fmtDate(s.session_date).replace(/ \(.\)$/, "")}
                  </span>
                  <span>
                    <span className="home-title">{course.code ? `${course.code} ` : ""}{course.title}</span>
                    <span className="home-sub">
                      {s.start_time ? `${s.start_time}${s.end_time ? `~${s.end_time}` : ""}` : ""}
                      {s.room ? ` · ${s.room}` : ""}
                      {s.topic ? ` · ${s.topic}` : ""}
                    </span>
                  </span>
                </Link>
              ))
            )}
            {recentAtt.length > 0 && (
              <p className="ask-note" style={{ paddingTop: 8 }}>
                최근 출석:{" "}
                {recentAtt.map(({ session: s, status }) => (
                  <span key={s.id} className={`att-dot ${status ?? "none"}`} title={`${fmtDate(s.session_date)} ${status ? ATTENDANCE_LABEL[status] : "미체크"}`}>
                    {status ? ATTENDANCE_LABEL[status] : "—"}
                  </span>
                ))}
              </p>
            )}
          </div>

          {/* 과제 */}
          <div className="panel">
            <div className="panel-head">
              <h2>과제</h2>
              <Link href="/assignments" className="btn-link">{openCount ? `제출할 과제 ${openCount}개 →` : "전체 보기 →"}</Link>
            </div>
            {tasks.length === 0 ? (
              <p className="empty" style={{ padding: 18 }}>아직 내준 과제가 없습니다.</p>
            ) : (
              tasks.slice(0, 4).map(({ task, submission, state, course }) => (
                <Link key={task.id} href={`/assignments#task-${task.id}`} className="home-row">
                  <span className={`badge ${state === "graded" ? "b-done" : state === "submitted" ? "b-mid" : state === "missed" ? "b-none" : "b-new"}`} style={{ alignSelf: "center" }}>
                    {state === "graded" ? `${submission?.score}/${task.max_score}` : TASK_LABEL[state]}
                  </span>
                  <span>
                    <span className="home-title">{task.title}</span>
                    <span className="home-sub">{course.title}{task.due_at ? ` · ${fmtDateTime(task.due_at)}까지` : ""}</span>
                  </span>
                </Link>
              ))
            )}
          </div>

          {/* 성적 */}
          <div className="panel">
            <div className="panel-head">
              <h2>최근 성적</h2>
              <Link href="/grades" className="btn-link">성적표 →</Link>
            </div>
            {recentGrades.length === 0 ? (
              <p className="empty" style={{ padding: 18 }}>아직 기록된 점수가 없습니다.</p>
            ) : (
              recentGrades.map((g) => (
                <Link key={g.key} href={`/grades#course-${g.course.id}`} className="home-row">
                  <span className="home-score num"><b>{g.score}</b><small>/{g.max}</small></span>
                  <span>
                    <span className="home-title">{g.title}</span>
                    <span className="home-sub">{g.kind} · {g.course.title}{g.when ? ` · ${fmtDate(g.when)}` : ""}</span>
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>

        {/* 수강 중인 강좌 ---------------------------------------------- */}
        <div>
          <div className="page-head" style={{ marginBottom: 12 }}>
            <h1 style={{ fontSize: 22 }}>수강 중인 강좌</h1>
            <p>{courses.length === 0 ? "아직 열린 강좌가 없습니다." : "강좌를 누르면 회차 목록과 자료실로 갑니다."}</p>
          </div>

          {courses.length === 0 ? (
            <div className="panel">
              <div className="empty">
                <p>선생님이 강좌를 열어 주면 여기에 나타납니다.</p>
                <p style={{ marginTop: 10 }}>
                  <Link href="/courses" className="btn-link">개설 강좌 둘러보기 →</Link>
                </p>
              </div>
            </div>
          ) : (
            <div className="cards">
              {sorted.map((r) => (
                <CourseCard
                  key={r.course.id}
                  course={r.course}
                  teacher={r.teacher}
                  lectureCount={r.lectures.length}
                  left={enrolledIds.has(r.course.id) ? daysLeft(expiryOf.get(r.course.id) ?? null) : null}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
