import Link from "next/link";
import { notFound } from "next/navigation";
import SiteHeader from "../../SiteHeader";
import { startEnroll } from "../actions";
import { currentStudent } from "@/lib/student";
import { db, type Course, type Lecture, type Material } from "@/lib/supabase";
import { daysLeft, fmtDate, priceOf, won } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function CourseDetail({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug: rawSlug } = await params;
  // 한글 슬러그(예: /courses/고2-수학)는 주소창에서 퍼센트 인코딩돼 들어옵니다.
  const slug = safeDecode(rawSlug);
  const me = await currentStudent();

  const { data: course } = await db.from("courses").select("*").eq("slug", slug).maybeSingle();
  if (!course || (!course.is_published && !me)) notFound();
  const c = course as Course;

  const [{ data: lectures }, { data: materials }, enrollRes] = await Promise.all([
    db.from("lectures").select("*").eq("course_id", c.id).order("lesson_no"),
    db.from("materials").select("*").eq("course_id", c.id),
    me
      ? db.from("enrollments").select("*").eq("student_id", me.id).eq("course_id", c.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const list = (lectures ?? []) as Lecture[];
  const files = (materials ?? []) as Material[];
  const enrollment = (enrollRes?.data ?? null) as { status: string; expires_at: string | null } | null;

  const active =
    enrollment?.status === "active" &&
    (!enrollment.expires_at || new Date(enrollment.expires_at).getTime() > Date.now());

  const price = priceOf(c);
  const totalMin = Math.round(list.reduce((s, l) => s + l.duration_sec, 0) / 60);
  const left = active ? daysLeft(enrollment?.expires_at ?? null) : null;

  return (
    <>
      <SiteHeader student={me} current="courses" />

      <div className="wrap stack">
        <Link href="/courses" className="back">← 강좌 목록</Link>

        <div className="course">
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="card-tags" style={{ marginBottom: 8 }}>
              {c.subject && <span className="tag on-board">{c.subject}</span>}
              {c.grade && <span className="tag on-board">{c.grade}</span>}
              {!c.is_published && <span className="tag on-board">비공개</span>}
            </div>
            <h1>{c.title}</h1>
            {c.summary && <p className="when">{c.summary}</p>}
          </div>
          <div className="course-stat">
            <div className="big num">{list.length}</div>
            <div className="lbl">회차 · {totalMin}분</div>
          </div>
        </div>

        <div className="two">
          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            {c.description && (
              <div className="panel">
                <div className="panel-head"><h2>강좌 소개</h2></div>
                <p className="prose">{c.description}</p>
              </div>
            )}

            <div className="panel">
              <div className="panel-head">
                <h2>커리큘럼</h2>
                <span className="meta">{list.length}개 회차</span>
              </div>
              {list.length === 0 ? (
                <p className="empty">아직 등록된 회차가 없습니다.</p>
              ) : (
                list.map((l) => {
                  const open = active || l.is_preview;
                  const inner = (
                    <>
                      <span className="lesson-no num">{l.lesson_no}</span>
                      <span>
                        <span className="lesson-title">{l.title}</span>
                        <span className="lesson-meta">
                          <span>{fmtDate(l.lesson_date)}</span>
                          <i className="dot" />
                          <span className="num">{Math.round(l.duration_sec / 60)}분</span>
                        </span>
                      </span>
                      {l.is_preview ? (
                        <span className="badge b-new">맛보기</span>
                      ) : open ? (
                        <span className="badge b-done">시청 가능</span>
                      ) : (
                        <span className="badge b-none">수강 신청 후</span>
                      )}
                    </>
                  );
                  return open && me ? (
                    <Link key={l.id} href={`/lecture/${l.id}`} className="lesson">{inner}</Link>
                  ) : (
                    <div key={l.id} className="lesson locked">{inner}</div>
                  );
                })
              )}
            </div>

            {files.length > 0 && (
              <div className="panel">
                <div className="panel-head"><h2>수업 자료</h2></div>
                {files.map((f) => (
                  <div key={f.id} className="lesson" style={{ gridTemplateColumns: "1fr auto" }}>
                    <span className="lesson-title">{f.title}</span>
                    {active ? (
                      <a className="ghost-btn" href={f.url} target="_blank" rel="noreferrer">
                        {f.kind === "pdf" ? "PDF 열기" : "링크 열기"}
                      </a>
                    ) : (
                      <span className="badge b-none">수강 신청 후</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <aside className="sticky-side">
            <div className="panel">
              <div className="panel-head"><h2>수강 신청</h2></div>

              <dl className="side-list">
                <div className="kv">
                  <dt>수강 기간</dt>
                  <dd className="num">{c.period_days}일</dd>
                </div>
                <div className="kv">
                  <dt>회차</dt>
                  <dd className="num">{list.length}개</dd>
                </div>
                <div className="kv">
                  <dt>수강료</dt>
                  <dd>
                    {price === 0 ? (
                      <b className="free">무료</b>
                    ) : (
                      <span className="price">
                        {c.sale_price != null && c.sale_price < c.price && (
                          <s className="num">{won(c.price)}</s>
                        )}
                        <b className="num">{won(price)}</b>
                      </span>
                    )}
                  </dd>
                </div>
              </dl>

              <div style={{ padding: "14px 16px 16px" }}>
                {active ? (
                  <>
                    <Link href="/" className="btn block">내 강의실로 가기</Link>
                    {left != null && (
                      <p className="hint">
                        수강 기간 {left > 0 ? `${left}일 남았습니다` : "이 끝났습니다"}
                      </p>
                    )}
                  </>
                ) : !me ? (
                  <>
                    <Link
                      href={`/login?next=${encodeURIComponent(`/courses/${c.slug}`)}`}
                      className="btn block"
                    >
                      로그인하고 신청하기
                    </Link>
                    <p className="hint">
                      처음이시면 <Link href="/signup" className="btn-link">수강 신청서 작성</Link>
                    </p>
                  </>
                ) : (
                  <form action={startEnroll}>
                    <input type="hidden" name="slug" value={c.slug} />
                    <button className="btn block" type="submit">
                      {price === 0 ? "무료로 수강 신청" : `${won(price)} 결제하고 수강`}
                    </button>
                    <p className="hint">결제 후 바로 시청할 수 있습니다.</p>
                  </form>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}

/** 잘못된 인코딩이 와도 페이지가 터지지 않게 감싸 둡니다. */
function safeDecode(v: string) {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}
