import Link from "next/link";
import Nav from "../Nav";
import { requireAdmin, addCourse, updateCourse, addMaterial, deleteMaterial } from "../actions";
import { db, type Course, type Lecture, type Material } from "@/lib/supabase";
import { priceOf, won } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function AdminCourses() {
  await requireAdmin();

  const [{ data: courses }, { data: lectures }, { data: enrollments }, { data: materials }] =
    await Promise.all([
      db.from("courses").select("*").order("created_at", { ascending: false }),
      db.from("lectures").select("id, course_id, lesson_no, title, duration_sec"),
      db.from("enrollments").select("course_id, status"),
      db.from("materials").select("*"),
    ]);

  const list = (courses ?? []) as Course[];
  const allLectures = (lectures ?? []) as Lecture[];
  const files = (materials ?? []) as Material[];

  const countEnrolled = (id: string) =>
    ((enrollments ?? []) as any[]).filter((e) => e.course_id === id && e.status === "active").length;

  return (
    <>
      <Nav current="courses" />
      <div className="wrap stack">
        <div className="panel">
          <div className="panel-head">
            <h2>새 강좌 만들기</h2>
            <span className="meta">강좌 = 결제와 수강신청의 단위</span>
          </div>

          <form action={addCourse} className="form">
            <div className="field wide">
              <label htmlFor="title">강좌 이름</label>
              <input id="title" name="title" placeholder="고2 수학 · 지수로그 집중" required />
            </div>
            <div className="field">
              <label htmlFor="subject">과목</label>
              <input id="subject" name="subject" placeholder="수학" />
            </div>
            <div className="field">
              <label htmlFor="grade">학년</label>
              <input id="grade" name="grade" placeholder="고2" />
            </div>
            <div className="field wide">
              <label htmlFor="summary">한 줄 소개</label>
              <input id="summary" name="summary" placeholder="주 2회 50분, 총 12회차" />
            </div>
            <div className="field wide">
              <label htmlFor="description">상세 설명</label>
              <textarea id="description" name="description" rows={4} placeholder="어떤 학생에게 맞는 강좌인지, 무엇을 다루는지 적어 주세요." />
            </div>
            <div className="field">
              <label htmlFor="price">수강료 (원)</label>
              <input id="price" name="price" inputMode="numeric" defaultValue={0} />
            </div>
            <div className="field">
              <label htmlFor="sale_price">할인가 (선택)</label>
              <input id="sale_price" name="sale_price" inputMode="numeric" placeholder="비워두면 정가" />
            </div>
            <div className="field">
              <label htmlFor="period_days">수강 기간 (일)</label>
              <input id="period_days" name="period_days" type="number" min={1} defaultValue={90} />
            </div>
            <div className="field checks">
              <label className="chk">
                <input type="checkbox" name="is_published" /> 바로 공개
              </label>
              <label className="chk">
                <input type="checkbox" name="is_free" /> 무료 강좌
              </label>
            </div>
            <div className="wide">
              <button className="btn" type="submit">강좌 만들기</button>
            </div>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>강좌 목록</h2>
            <span className="meta">{list.length}개</span>
          </div>

          {list.length === 0 ? (
            <p className="empty">아직 만든 강좌가 없습니다.</p>
          ) : (
            list.map((c) => {
              const mine = allLectures.filter((l) => l.course_id === c.id);
              const cFiles = files.filter((f) => f.course_id === c.id);
              return (
                <div key={c.id} className="admin-row">
                  <div className="admin-row-head">
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div className="lesson-title">
                        <Link href={`/courses/${c.slug}`} className="btn-link">{c.title}</Link>
                      </div>
                      <div className="lesson-meta">
                        <span className="num">/{c.slug}</span>
                        <i className="dot" />
                        <span className="num">{mine.length}회차</span>
                        <i className="dot" />
                        <span className="num">{c.period_days}일</span>
                        <i className="dot" />
                        <span className="num">{priceOf(c) === 0 ? "무료" : won(priceOf(c))}</span>
                      </div>
                    </div>
                    <span className={c.is_published ? "badge b-done" : "badge b-none"}>
                      {c.is_published ? "공개" : "비공개"}
                    </span>
                    <span className="badge b-mid num">{countEnrolled(c.id)}명 수강</span>
                  </div>

                  <details>
                    <summary>강좌 정보 고치기</summary>
                    <form action={updateCourse}>
                      <input type="hidden" name="course_id" value={c.id} />
                      <div className="form" style={{ padding: "12px 0 0" }}>
                        <div className="field wide">
                          <label>강좌 이름</label>
                          <input name="title" defaultValue={c.title} />
                        </div>
                        <div className="field">
                          <label>과목</label>
                          <input name="subject" defaultValue={c.subject ?? ""} />
                        </div>
                        <div className="field">
                          <label>학년</label>
                          <input name="grade" defaultValue={c.grade ?? ""} />
                        </div>
                        <div className="field wide">
                          <label>한 줄 소개</label>
                          <input name="summary" defaultValue={c.summary ?? ""} />
                        </div>
                        <div className="field wide">
                          <label>상세 설명</label>
                          <textarea name="description" rows={4} defaultValue={c.description ?? ""} />
                        </div>
                        <div className="field">
                          <label>수강료 (원)</label>
                          <input name="price" inputMode="numeric" defaultValue={c.price} />
                        </div>
                        <div className="field">
                          <label>할인가</label>
                          <input name="sale_price" inputMode="numeric" defaultValue={c.sale_price ?? ""} />
                        </div>
                        <div className="field">
                          <label>수강 기간 (일)</label>
                          <input name="period_days" type="number" min={1} defaultValue={c.period_days} />
                        </div>
                        <div className="field checks">
                          <label className="chk">
                            <input type="checkbox" name="is_published" defaultChecked={c.is_published} /> 공개
                          </label>
                          <label className="chk">
                            <input type="checkbox" name="is_free" defaultChecked={c.is_free} /> 무료
                          </label>
                        </div>
                        <div className="wide">
                          <button className="btn" type="submit">저장</button>
                        </div>
                      </div>
                    </form>
                  </details>

                  <details>
                    <summary>강좌 공통 자료 ({cFiles.length})</summary>
                    <div style={{ paddingTop: 10 }}>
                      {cFiles.map((f) => (
                        <div key={f.id} className="file-row">
                          <a href={f.url} target="_blank" rel="noreferrer" className="btn-link">
                            {f.title}
                          </a>
                          <form action={deleteMaterial}>
                            <input type="hidden" name="id" value={f.id} />
                            <button className="ghost-btn" type="submit">삭제</button>
                          </form>
                        </div>
                      ))}
                      <form action={addMaterial} className="inline-form">
                        <input type="hidden" name="course_id" value={c.id} />
                        <input name="title" placeholder="자료 이름" required />
                        <input name="url" placeholder="https://… (PDF 주소나 링크)" required />
                        <button className="ghost-btn" type="submit">추가</button>
                      </form>
                    </div>
                  </details>

                  {mine.length > 0 && (
                    <div className="mini-list">
                      {mine
                        .sort((a, b) => a.lesson_no - b.lesson_no)
                        .map((l) => (
                          <span key={l.id} className="mini">
                            <b className="num">{l.lesson_no}</b> {l.title}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
