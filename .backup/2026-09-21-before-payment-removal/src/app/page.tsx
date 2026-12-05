import Link from "next/link";
import SiteHeader from "./SiteHeader";
import { requireStudent } from "@/lib/student";
import { db, type Course, type Lecture } from "@/lib/supabase";
import { COMPLETE_THRESHOLD, daysLeft, fmtDate, percentOf } from "@/lib/config";

export const dynamic = "force-dynamic";

const DONE = COMPLETE_THRESHOLD * 100;

export default async function StudentHome() {
  const me = await requireStudent();

  const [assignRes, progRes, enrollRes, noticeRes] = await Promise.all([
    db.from("assignments").select("lecture_id, due_date").eq("student_id", me.id),
    db.from("progress").select("lecture_id, watched_sec").eq("student_id", me.id),
    db.from("enrollments").select("course_id, status, expires_at").eq("student_id", me.id).eq("status", "active"),
    db.from("notices").select("*").order("created_at", { ascending: false }).limit(3),
  ]);

  const assigns = (assignRes.data ?? []) as { lecture_id: string; due_date: string | null }[];
  const lectureIds = assigns.map((a) => a.lecture_id);

  const courseIds = ((enrollRes.data ?? []) as { course_id: string }[]).map((e) => e.course_id);

  const [lectureRes, courseRes] = await Promise.all([
    lectureIds.length
      ? db.from("lectures").select("*").in("id", lectureIds)
      : Promise.resolve({ data: [] as Lecture[] }),
    courseIds.length
      ? db.from("courses").select("*").in("id", courseIds)
      : Promise.resolve({ data: [] as Course[] }),
  ]);

  const lectures = (lectureRes.data ?? []) as Lecture[];
  const courses = (courseRes.data ?? []) as Course[];
  const expiryOf = new Map(
    ((enrollRes.data ?? []) as { course_id: string; expires_at: string | null }[]).map((e) => [
      e.course_id,
      e.expires_at,
    ])
  );

  const watchedBy = new Map(
    ((progRes.data ?? []) as { lecture_id: string; watched_sec: number }[]).map((p) => [
      p.lecture_id,
      p.watched_sec,
    ])
  );
  const dueBy = new Map(assigns.map((a) => [a.lecture_id, a.due_date]));

  const rows = lectures
    .map((l) => ({
      ...l,
      due_date: dueBy.get(l.id) ?? null,
      pct: percentOf(watchedBy.get(l.id) ?? 0, l.duration_sec),
    }))
    .sort((a, b) => b.lesson_no - a.lesson_no);

  const done = rows.filter((l) => l.pct >= DONE).length;

  // 강좌별 진도 --------------------------------------------------------
  const byCourse = courses.map((c) => {
    const mine = rows.filter((l) => l.course_id === c.id);
    const fin = mine.filter((l) => l.pct >= DONE).length;
    return {
      course: c,
      total: mine.length,
      done: fin,
      pct: mine.length ? Math.round((fin / mine.length) * 100) : 0,
      left: daysLeft(expiryOf.get(c.id) ?? null),
    };
  });

  const notices = (noticeRes.data ?? []) as { id: string; title: string; created_at: string }[];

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
            <div className="big num">
              {done} / {rows.length}
            </div>
            <div className="lbl">시청 완료</div>
          </div>
        </div>

        {notices.length > 0 && (
          <div className="notice-strip">
            <span className="badge b-new">공지</span>
            <Link href="/notices">{notices[0].title}</Link>
            <span className="meta">{fmtDate(notices[0].created_at)}</span>
          </div>
        )}

        {byCourse.length > 0 && (
          <div className="panel">
            <div className="panel-head">
              <h2>수강 중인 강좌</h2>
              <span className="meta">{byCourse.length}개</span>
            </div>
            <div className="course-rows">
              {byCourse.map(({ course, total, done: d, pct, left }) => (
                <Link key={course.id} href={`/courses/${course.slug}`} className="course-row">
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div className="lesson-title">{course.title}</div>
                    <div className="lesson-meta">
                      {course.subject && <span>{course.subject}</span>}
                      {course.grade && (<><i className="dot" /><span>{course.grade}</span></>)}
                      <i className="dot" />
                      <span className="num">{d}/{total}회차</span>
                      {left != null && (
                        <>
                          <i className="dot" />
                          <span className={left <= 7 ? "warn-text" : undefined}>
                            {left > 0 ? `${left}일 남음` : "기간 만료"}
                          </span>
                        </>
                      )}
                    </div>
                    <span className="bar">
                      <span style={{ width: `${pct}%` }} />
                    </span>
                  </div>
                  <span className="badge b-done num">{pct}%</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="panel">
          <div className="panel-head">
            <h2>수업 녹화</h2>
            <span className="meta">최근 회차가 위에 있습니다</span>
          </div>

          {rows.length === 0 ? (
            <div className="empty">
              <p>아직 배정된 영상이 없습니다.</p>
              <p style={{ marginTop: 10 }}>
                <Link href="/courses" className="btn-link">강좌 둘러보기 →</Link>
              </p>
            </div>
          ) : (
            rows.map((l) => (
              <Link key={l.id} href={`/lecture/${l.id}`} className="lesson">
                <span className="lesson-no num">{l.lesson_no}</span>
                <span>
                  <span className="lesson-title">{l.title}</span>
                  <span className="lesson-meta">
                    <span>{fmtDate(l.lesson_date)}</span>
                    <i className="dot" />
                    <span className="num">{Math.round(l.duration_sec / 60)}분</span>
                    {l.due_date && (
                      <>
                        <i className="dot" />
                        <span>{fmtDate(l.due_date)}까지</span>
                      </>
                    )}
                  </span>
                  {l.pct > 0 && (
                    <span className="bar">
                      <span style={{ width: `${l.pct}%` }} />
                    </span>
                  )}
                </span>
                {l.pct >= DONE ? (
                  <span className="badge b-done">시청 완료</span>
                ) : l.pct > 0 ? (
                  <span className="badge b-mid">{l.pct}% 보는 중</span>
                ) : (
                  <span className="badge b-none">미시청</span>
                )}
              </Link>
            ))
          )}
        </div>
      </div>
    </>
  );
}
