import Link from "next/link";
import SiteHeader from "../SiteHeader";
import CourseCard from "../CourseCard";
import { requireStudent } from "@/lib/student";
import { db, type Course } from "@/lib/supabase";
import { daysLeft, fmtDate } from "@/lib/config";
import { sortByCategory } from "@/lib/catalog";

export const dynamic = "force-dynamic";

/**
 * 내 강의실 (로그인 후 홈).
 * 온라인 강의에 집중하므로 수강 중인 강좌 카드와 공지만 둡니다.
 * 과제·성적·출석 요약은 config.showAcademicFeatures 로 꺼 두었습니다(코드는 남아 있음).
 */
export default async function MyRoom() {
  const me = await requireStudent("/my");

  const { data: enrollRows } = await db
    .from("enrollments")
    .select("course_id, expires_at")
    .eq("student_id", me.id)
    .eq("status", "active");
  const enrollments = (enrollRows ?? []) as { course_id: string; expires_at: string | null }[];
  const courseIds = enrollments.map((e) => e.course_id);
  const expiryOf = new Map(enrollments.map((e) => [e.course_id, e.expires_at]));

  let courses: Course[] = [];
  const teacherName = new Map<string, string>();
  const lectureCount = new Map<string, number>();
  if (courseIds.length) {
    const [{ data: cs }, { data: lecs }] = await Promise.all([
      db.from("courses").select("*").in("id", courseIds),
      db.from("lectures").select("course_id").in("course_id", courseIds),
    ]);
    courses = (cs ?? []) as Course[];
    (lecs ?? []).forEach((l: { course_id: string | null }) => {
      if (l.course_id) lectureCount.set(l.course_id, (lectureCount.get(l.course_id) ?? 0) + 1);
    });
    const teacherIds = [...new Set(courses.map((c) => c.teacher_id).filter(Boolean))] as string[];
    if (teacherIds.length) {
      const { data: ts } = await db.from("teachers").select("id, name").in("id", teacherIds);
      (ts ?? []).forEach((t: { id: string; name: string }) => teacherName.set(t.id, t.name));
    }
  }
  const sorted = sortByCategory(courses);

  // 전체 공지 + 수강 중 강좌 공지, 최신순 5개
  const { data: noticeRows } = await db
    .from("notices")
    .select("*")
    .order("pinned", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(20);
  const notices = ((noticeRows ?? []) as { id: string; title: string; course_id: string | null; pinned: boolean; created_at: string }[])
    .filter((n) => n.course_id == null || courseIds.includes(n.course_id))
    .slice(0, 5);

  return (
    <>
      <SiteHeader student={me} current="home" />

      <div className="wrap stack">
        <div className="course">
          <div>
            <h1>{me.name} 님의 강의실</h1>
            <p className="when">수업 녹화본은 수업 다음 날 올라갑니다</p>
          </div>
          <div className="course-stat">
            <div className="big num">{courses.length}</div>
            <div className="lbl">수강 중인 강좌</div>
          </div>
        </div>

        {notices.length > 0 && (
          <div className="panel">
            <div className="panel-head">
              <h2>공지</h2>
              <Link href="/notices" className="btn-link">전체 보기 →</Link>
            </div>
            {notices.map((n) => (
              <Link key={n.id} href="/notices" className="lesson" style={{ gridTemplateColumns: "1fr auto" }}>
                <span className="lesson-title">
                  {n.pinned && <span className="badge b-new" style={{ marginRight: 8 }}>고정</span>}
                  {n.title}
                </span>
                <span className="lesson-meta">{fmtDate(n.created_at)}</span>
              </Link>
            ))}
          </div>
        )}

        <div>
          <div className="page-head" style={{ marginBottom: 12 }}>
            <h1 style={{ fontSize: 22 }}>수강 중인 강좌</h1>
            <p>{courses.length === 0 ? "아직 수강 중인 강좌가 없습니다." : "강좌를 누르면 회차 목록과 자료실로 갑니다."}</p>
          </div>

          {courses.length === 0 ? (
            <div className="panel">
              <div className="empty">
                <p>수강 중인 강좌가 여기에 나타납니다.</p>
                <p style={{ marginTop: 10 }}>
                  <Link href="/courses" className="btn-link">강좌 둘러보기 →</Link>
                </p>
              </div>
            </div>
          ) : (
            <div className="cards">
              {sorted.map((c) => (
                <CourseCard
                  key={c.id}
                  course={c}
                  teacher={c.teacher_id ? teacherName.get(c.teacher_id) ?? null : null}
                  lectureCount={lectureCount.get(c.id) ?? 0}
                  left={daysLeft(expiryOf.get(c.id) ?? null)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
