import Link from "next/link";
import SiteHeader from "./SiteHeader";
import PublicCourseCard from "./PublicCourseCard";
import { currentStudent } from "@/lib/student";
import { db, type Course } from "@/lib/supabase";
import { MAIN_HERO, fmtDate } from "@/lib/config";
import { sortByCategory } from "@/lib/catalog";

export const dynamic = "force-dynamic";

/**
 * 공개 메인. 로그인 여부와 무관하게 누구나 봅니다.
 * 공개(is_public)된 강좌만 노출합니다 — 비공개 강좌·영상·자료는 어디에도 나오지 않습니다.
 * 맛보기(is_preview)는 여기에 노출하지 않습니다.
 */
export default async function PublicHome() {
  const me = await currentStudent();

  const { data: courseRows } = await db
    .from("courses")
    .select("*")
    .eq("is_public", true)
    .eq("is_archived", false);
  const courses = sortByCategory((courseRows ?? []) as Course[]);
  const courseIds = courses.map((c) => c.id);

  const teacherName = new Map<string, string>();
  const lectureCount = new Map<string, number>();
  const courseThumb = new Map<string, string>();
  let recent: { id: string; title: string; lesson_date: string; duration_sec: number; slug: string; thumbnail: string | null }[] = [];

  if (courseIds.length) {
    const slugOf = new Map(courses.map((c) => [c.id, c.slug]));
    const [{ data: lecs }, { data: ts }] = await Promise.all([
      db.from("lectures").select("id, title, lesson_date, duration_sec, course_id, is_preview, thumbnail_url").in("course_id", courseIds),
      (() => {
        const teacherIds = [...new Set(courses.map((c) => c.teacher_id).filter(Boolean))] as string[];
        return teacherIds.length
          ? db.from("teachers").select("id, name").in("id", teacherIds)
          : Promise.resolve({ data: [] });
      })(),
    ]);
    (ts ?? []).forEach((t: { id: string; name: string }) => teacherName.set(t.id, t.name));

    const lectures = (lecs ?? []) as { id: string; title: string; lesson_date: string; duration_sec: number; course_id: string; is_preview: boolean; thumbnail_url: string | null }[];
    lectures.forEach((l) => {
      lectureCount.set(l.course_id, (lectureCount.get(l.course_id) ?? 0) + 1);
      // 강좌 카드 대표 썸네일 — 맛보기 아닌 회차의 첫 썸네일
      if (!l.is_preview && l.thumbnail_url && !courseThumb.has(l.course_id)) courseThumb.set(l.course_id, l.thumbnail_url);
    });
    // 새로 올라온 수업 — 맛보기 제외, 최근 수업일 순 6개
    recent = lectures
      .filter((l) => !l.is_preview)
      .sort((a, b) => b.lesson_date.localeCompare(a.lesson_date))
      .slice(0, 6)
      .map((l) => ({ id: l.id, title: l.title, lesson_date: l.lesson_date, duration_sec: l.duration_sec, slug: slugOf.get(l.course_id) ?? "", thumbnail: l.thumbnail_url }));
  }

  return (
    <>
      <SiteHeader student={me} current="home" />

      <div className="wrap stack">
        {/* 히어로 ------------------------------------------------------- */}
        <section className="hero">
          <div className="hero-copy">
            <h1>{MAIN_HERO.heading}</h1>
            <p>{MAIN_HERO.sub}</p>
            <Link href="/courses" className="btn">강좌 보러 가기</Link>
          </div>
          <div className="hero-thumb">
            {MAIN_HERO.image ? <img src={MAIN_HERO.image} alt="" /> : <span className="pub-thumb-empty" aria-hidden />}
          </div>
        </section>

        {/* 강좌 ------------------------------------------------------- */}
        <section>
          <div className="page-head" style={{ marginBottom: 14 }}>
            <h1 style={{ fontSize: 22 }}>강좌</h1>
            <p>{courses.length === 0 ? "공개된 강좌가 아직 없습니다." : "강좌를 눌러 자세히 보고 수강 신청할 수 있습니다."}</p>
          </div>
          {courses.length > 0 && (
            <div className="pub-cards">
              {courses.map((c) => (
                <PublicCourseCard
                  key={c.id}
                  course={c}
                  teacher={c.teacher_id ? teacherName.get(c.teacher_id) ?? null : null}
                  lectureCount={lectureCount.get(c.id) ?? 0}
                  thumbnail={courseThumb.get(c.id) ?? null}
                />
              ))}
            </div>
          )}
        </section>

        {/* 새로 올라온 수업 -------------------------------------------- */}
        {recent.length > 0 && (
          <section>
            <div className="page-head" style={{ marginBottom: 12 }}>
              <h1 style={{ fontSize: 22 }}>새로 올라온 수업</h1>
            </div>
            <div className="panel">
              {recent.map((l) => (
                <Link key={l.id} href={`/courses/${l.slug}`} className="lesson" style={{ gridTemplateColumns: "72px 96px 1fr auto" }}>
                  <span className="thumb-sm">
                    {l.thumbnail ? <img src={l.thumbnail} alt="" /> : <span className="pub-thumb-empty" aria-hidden />}
                  </span>
                  <span className="lesson-meta num">{fmtDate(l.lesson_date)}</span>
                  <span className="lesson-title">{l.title}</span>
                  <span className="lesson-meta">
                    <span className="num">{Math.round(l.duration_sec / 60)}분</span>
                    <span aria-hidden style={{ marginLeft: 8 }}>→</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
