import Link from "next/link";
import SiteHeader from "../SiteHeader";
import { currentStudent } from "@/lib/student";
import { db, type Course, type Lecture } from "@/lib/supabase";
import { priceOf, won } from "@/lib/config";

export const dynamic = "force-dynamic";

export const metadata = { title: "강좌" };

export default async function CoursesPage() {
  const me = await currentStudent();

  const [{ data: courses }, { data: lectures }, enrolled] = await Promise.all([
    db.from("courses").select("*").eq("is_published", true).order("created_at", { ascending: false }),
    db.from("lectures").select("id, course_id, duration_sec"),
    me
      ? db.from("enrollments").select("course_id").eq("student_id", me.id).eq("status", "active")
      : Promise.resolve({ data: [] }),
  ]);

  const list = (courses ?? []) as Course[];
  const all = (lectures ?? []) as Pick<Lecture, "id" | "course_id" | "duration_sec">[];
  const mine = new Set(((enrolled?.data ?? []) as { course_id: string }[]).map((e) => e.course_id));

  const statOf = (id: string) => {
    const ls = all.filter((l) => l.course_id === id);
    return { count: ls.length, minutes: Math.round(ls.reduce((s, l) => s + l.duration_sec, 0) / 60) };
  };

  return (
    <>
      <SiteHeader student={me} current="courses" />

      <div className="wrap stack">
        <div className="page-head">
          <h1>강좌</h1>
          <p>수업 녹화본을 강좌 단위로 수강 신청할 수 있습니다.</p>
        </div>

        {list.length === 0 ? (
          <div className="panel">
            <p className="empty">아직 공개된 강좌가 없습니다.</p>
          </div>
        ) : (
          <div className="cards">
            {list.map((c) => {
              const { count, minutes } = statOf(c.id);
              const p = priceOf(c);
              const isMine = mine.has(c.id);
              return (
                <Link key={c.id} href={`/courses/${c.slug}`} className="card">
                  <div className="card-top">
                    <div className="card-tags">
                      {c.subject && <span className="tag">{c.subject}</span>}
                      {c.grade && <span className="tag">{c.grade}</span>}
                    </div>
                    <h2>{c.title}</h2>
                    {c.summary && <p className="card-sum">{c.summary}</p>}
                  </div>
                  <div className="card-foot">
                    <span className="lesson-meta">
                      <span className="num">{count}회차</span>
                      <i className="dot" />
                      <span className="num">{minutes}분</span>
                      <i className="dot" />
                      <span className="num">{c.period_days}일 수강</span>
                    </span>
                    {isMine ? (
                      <span className="badge b-done">수강 중</span>
                    ) : p === 0 ? (
                      <span className="price free">무료</span>
                    ) : (
                      <span className="price">
                        {c.sale_price != null && c.sale_price < c.price && (
                          <s className="num">{won(c.price)}</s>
                        )}
                        <b className="num">{won(p)}</b>
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
