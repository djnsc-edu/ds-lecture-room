import Link from "next/link";
import SiteHeader from "../SiteHeader";
import CourseCard from "../CourseCard";
import CatalogSearch, { type CatalogItem } from "./CatalogSearch";
import { currentStudent } from "@/lib/student";
import { db, pageAll, type Course, type Lecture, type Teacher } from "@/lib/supabase";
import { daysLeft } from "@/lib/config";
import { WEEKDAYS, daysOf, hasTimetable, sortByCategory } from "@/lib/catalog";

export const dynamic = "force-dynamic";
export const metadata = { title: "강좌" };

/**
 * 강좌 탭.
 *   1. 내가 수강 중인 강좌 (로그인했을 때)
 *   2. 현장 강의 시간표 — 요일·시간이 정해진 개설 강좌
 *   3. 개설 강좌 — 강좌표를 분류별로 (중등·고등·경시·수능·논술·면접)
 *   4. 지난 강좌 — 녹화만 남은 강좌
 * 맨 위 검색창(CatalogSearch)에 글자를 넣으면 1·2 를 감추고 3·4 에서 맞는 강좌만 보여 줍니다. ?q= 로 공유 가능.
 */
export default async function CoursesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [me, { q }] = await Promise.all([currentStudent(), searchParams]);

  const [{ data: courses }, lectures, { data: teachers }, enrolled] = await Promise.all([
    db.from("courses").select("*").eq("is_published", true),
    pageAll<Pick<Lecture, "id" | "course_id">>(() => db.from("lectures").select("id, course_id")),
    db.from("teachers").select("id, name"),
    me
      ? db.from("enrollments").select("course_id, expires_at").eq("student_id", me.id).eq("status", "active")
      : Promise.resolve({ data: [] }),
  ]);

  const all = sortByCategory((courses ?? []) as Course[]);
  const open = all.filter((c) => !c.is_archived);
  const archived = all.filter((c) => c.is_archived);
  const teacherName = new Map(((teachers ?? []) as Pick<Teacher, "id" | "name">[]).map((t) => [t.id, t.name]));
  const lectureCount = new Map<string, number>();
  for (const l of lectures) {
    if (l.course_id) lectureCount.set(l.course_id, (lectureCount.get(l.course_id) ?? 0) + 1);
  }
  const myEnroll = new Map(
    ((enrolled?.data ?? []) as { course_id: string; expires_at: string | null }[]).map((e) => [e.course_id, e.expires_at])
  );
  const mine = all.filter((c) => myEnroll.has(c.id));
  const scheduled = open.filter(hasTimetable);

  const teacherOf = (c: Course) => (c.teacher_id ? teacherName.get(c.teacher_id) ?? null : null);
  const toItem = (c: Course): CatalogItem => ({
    course: c,
    teacher: teacherOf(c),
    lectures: lectureCount.get(c.id) ?? 0,
    mine: myEnroll.has(c.id),
  });

  return (
    <>
      <SiteHeader student={me} current="courses" />

      <div className="wrap stack">
        <div className="page-head">
          <h1>강좌</h1>
          <p>수학 강좌표입니다. 학년·단원·선생님으로 찾을 수 있고, 수강은 선생님이 열어 드립니다.</p>
        </div>

        <CatalogSearch open={open.map(toItem)} archived={archived.map(toItem)} initialQuery={(q ?? "").trim()}>
          {/* 1. 수강 중 ---------------------------------------------------- */}
          {me && (
            <div>
              <div className="cat-head">
                <h2>내가 수강 중인 강좌</h2>
                <span className="en">{mine.length}개</span>
              </div>
              {mine.length === 0 ? (
                <div className="panel"><p className="empty">아직 열린 강좌가 없습니다. 아래 강좌표를 보고 선생님께 말씀해 주세요.</p></div>
              ) : (
                <div className="cards">
                  {mine.map((c) => (
                    <CourseCard
                      key={c.id}
                      course={c}
                      teacher={teacherOf(c)}
                      lectureCount={lectureCount.get(c.id) ?? 0}
                      left={daysLeft(myEnroll.get(c.id) ?? null)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. 현강 시간표 ------------------------------------------------ */}
          {scheduled.length > 0 && (
            <div className="panel">
              <div className="panel-head">
                <h2>현장 강의 시간표</h2>
                <span className="meta">지금 개설된 {scheduled.length}개 강좌</span>
              </div>
              <div className="scroll">
                <table className="timetable">
                  <thead>
                    <tr>{WEEKDAYS.map((d) => <th key={d} scope="col">{d}</th>)}</tr>
                  </thead>
                  <tbody>
                    <tr>
                      {WEEKDAYS.map((d) => (
                        <td key={d}>
                          {scheduled
                            .filter((c) => daysOf(c).includes(d))
                            .sort((a, b) => (a.time_text ?? "").localeCompare(b.time_text ?? ""))
                            .map((c) => (
                              <Link key={c.id} href={`/courses/${c.slug}`} className={`tt-item${myEnroll.has(c.id) ? " mine" : ""}`}>
                                <b className="num">{c.time_text ?? "시간 미정"}</b>
                                <span>{c.code ? `${c.code} ` : ""}{c.title}</span>
                                <small>{[teacherOf(c) && `${teacherOf(c)} 선생님`, c.room].filter(Boolean).join(" · ")}</small>
                              </Link>
                            ))}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="ask-note">개강일과 정원은 아래 강좌표에 있습니다. 내가 수강 중인 강좌는 색이 칠해져 있습니다.</p>
            </div>
          )}

        </CatalogSearch>
      </div>
    </>
  );
}
