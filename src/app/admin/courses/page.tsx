import Link from "next/link";
import Nav from "../Nav";
import { addCourse, updateCourse, addMaterial, deleteMaterial } from "../actions";
import { db, type Course, type Lecture, type Material, type Teacher } from "@/lib/supabase";
import { materialHref, materialLabel, materialLinkProps, won } from "@/lib/config";
import { CATEGORY_ORDER, WEEKDAYS, daysOf, scheduleLine, sortByCategory } from "@/lib/catalog";
import { adminScope, courseInScope, requireAdmin, type Admin } from "@/lib/teacher";

export const dynamic = "force-dynamic";

const TRACKS = ["기본", "심화", "경시", "수능", "논술", "면접"];

export default async function AdminCourses() {
  const admin = await requireAdmin();
  const scope = await adminScope(admin);

  const [{ data: courses }, { data: lectures }, { data: enrollments }, { data: materials }, { data: teachers }] =
    await Promise.all([
      db.from("courses").select("*"),
      db.from("lectures").select("id, course_id, lesson_no, title, duration_sec"),
      db.from("enrollments").select("course_id, status"),
      db.from("materials").select("*"),
      db.from("teachers").select("id, name, active").order("created_at"),
    ]);

  const allCourses = sortByCategory((courses ?? []) as Course[]);
  // 선생님은 자기 강좌만 고칩니다. 학원 전체 개설 강좌는 아래에 읽기 전용으로.
  const list = allCourses.filter((c) => courseInScope(scope, c.id));
  const others = admin.isOwner ? [] : allCourses.filter((c) => !courseInScope(scope, c.id));
  const allLectures = (lectures ?? []) as Lecture[];
  const files = (materials ?? []) as Material[];
  const teacherList = ((teachers ?? []) as Pick<Teacher, "id" | "name" | "active">[]).filter((t) => t.active);
  const teacherName = new Map(((teachers ?? []) as Pick<Teacher, "id" | "name">[]).map((t) => [t.id, t.name]));

  const countEnrolled = (id: string) =>
    ((enrollments ?? []) as any[]).filter((e) => e.course_id === id && e.status === "active").length;

  return (
    <>
      <Nav current="courses" />
      <datalist id="section-names">
        <option value="강의 노트" />
        <option value="과제" />
        <option value="시험 대비" />
        <option value="일반 자료" />
      </datalist>
      <datalist id="category-names">
        {CATEGORY_ORDER.map((c) => <option key={c} value={c} />)}
      </datalist>

      <div className="wrap stack">
        <div className="panel">
          <div className="panel-head">
            <h2>새 강좌 만들기</h2>
            <span className="meta">강좌 = 회차를 묶는 단위. 강좌표에 실릴 정보를 같이 적습니다</span>
          </div>
          <form action={addCourse} className="form">
            <CourseFields admin={admin} teacherList={teacherList} />
            <div className="wide">
              <button className="btn" type="submit">강좌 만들기</button>
            </div>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>{admin.isOwner ? "강좌 목록" : "내 강좌"}</h2>
            <span className="meta">{list.length}개</span>
          </div>

          {list.length === 0 ? (
            <p className="empty">아직 만든 강좌가 없습니다.</p>
          ) : (
            list.map((c) => {
              const mine = allLectures.filter((l) => l.course_id === c.id);
              const cFiles = files.filter((f) => f.course_id === c.id);
              const sched = scheduleLine(c);
              return (
                <div key={c.id} className="admin-row">
                  <div className="admin-row-head">
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div className="lesson-title">
                        {c.code && <span className="tag num" style={{ marginRight: 8 }}>{c.code}</span>}
                        <Link href={`/courses/${c.slug}`} className="btn-link">{c.title}</Link>
                      </div>
                      <div className="lesson-meta">
                        {c.category && <span>{c.category}{c.track ? ` · ${c.track}` : ""}</span>}
                        <i className="dot" />
                        <span className="num">{mine.length}회차</span>
                        <i className="dot" />
                        <span>{c.teacher_id ? `${teacherName.get(c.teacher_id) ?? "?"} 선생님` : "담당 없음"}</span>
                        {sched && (<><i className="dot" /><span>{sched}{c.room ? ` · ${c.room}` : ""}</span></>)}
                        {c.tuition != null && (<><i className="dot" /><span className="num">{won(c.tuition_discount ?? c.tuition)}</span></>)}
                      </div>
                    </div>
                    {c.is_archived ? (
                      <span className="badge b-none">지난 강좌</span>
                    ) : (
                      <span className={c.is_published ? "badge b-done" : "badge b-none"}>
                        {c.is_published ? "공개" : "비공개"}
                      </span>
                    )}
                    <span className="badge b-mid num">{countEnrolled(c.id)}명 수강</span>
                  </div>

                  <details>
                    <summary>강좌 정보 고치기</summary>
                    <form action={updateCourse}>
                      <input type="hidden" name="course_id" value={c.id} />
                      <div className="form" style={{ padding: "12px 0 0" }}>
                        <CourseFields admin={admin} teacherList={teacherList} c={c} />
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
                          <a href={materialHref(f)} {...materialLinkProps(f)} className="btn-link">
                            <span className="tiny" style={{ marginRight: 6 }}>{f.section || "일반 자료"} · {materialLabel(f)}</span>
                            {f.title}
                          </a>
                          <form action={deleteMaterial}>
                            <input type="hidden" name="id" value={f.id} />
                            <button className="ghost-btn" type="submit">삭제</button>
                          </form>
                        </div>
                      ))}
                      <form action={addMaterial} className="inline-form upload">
                        <input type="hidden" name="course_id" value={c.id} />
                        <input name="section" list="section-names" placeholder="구역 (예: 과제)" style={{ flex: "0 1 150px" }} />
                        <input name="title" placeholder="자료 이름 (비우면 파일 이름)" />
                        <input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.hwp,.hwpx,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip" />
                        <input name="url" placeholder="또는 https://… 링크" />
                        <button className="ghost-btn" type="submit">추가</button>
                      </form>
                      <p className="tiny upload-hint">
                        파일을 고르거나 링크를 붙여 넣으세요. 파일은 20MB 까지, PDF·이미지·한글·오피스·zip.
                        구역은 자료실에서 묶어 보이는 이름입니다. 비우면 &quot;일반 자료&quot;.{" "}
                        <Link href={`/courses/${c.slug}/files`} className="btn-link">자료실 보기 →</Link>
                      </p>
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

        {!admin.isOwner && (
          <div className="panel">
            <div className="panel-head">
              <h2>학원 전체 개설 강좌</h2>
              <span className="meta">{allCourses.length}개 · 다른 선생님 강좌는 보기만 됩니다</span>
            </div>
            {others.length === 0 ? (
              <p className="empty">다른 선생님이 개설한 강좌가 없습니다.</p>
            ) : (
              others.map((c) => {
                const n = allLectures.filter((l) => l.course_id === c.id).length;
                const sched = scheduleLine(c);
                return (
                  <div key={c.id} className="admin-row">
                    <div className="admin-row-head">
                      <div style={{ flex: 1, minWidth: 200 }}>
                        <div className="lesson-title">
                          {c.code && <span className="tag num" style={{ marginRight: 8 }}>{c.code}</span>}
                          <Link href={`/courses/${c.slug}`} className="btn-link">{c.title}</Link>
                        </div>
                        <div className="lesson-meta">
                          {c.category && <span>{c.category}{c.track ? ` · ${c.track}` : ""}</span>}
                          <i className="dot" />
                          <span className="num">{n}회차</span>
                          <i className="dot" />
                          <span>{c.teacher_id ? `${teacherName.get(c.teacher_id) ?? "?"} 선생님` : "원장 관리"}</span>
                          {sched && (<><i className="dot" /><span>{sched}</span></>)}
                        </div>
                      </div>
                      <span className={c.is_archived ? "badge b-none" : c.is_published ? "badge b-done" : "badge b-none"}>
                        {c.is_archived ? "지난 강좌" : c.is_published ? "공개" : "비공개"}
                      </span>
                      <span className="badge b-mid num">{countEnrolled(c.id)}명 수강</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </>
  );
}

/** 강좌 폼 필드 — 새로 만들 때와 고칠 때 같은 칸을 씁니다. c 가 있으면 기본값을 채웁니다. */
function CourseFields({
  admin,
  teacherList,
  c,
}: {
  admin: Admin;
  teacherList: Pick<Teacher, "id" | "name">[];
  c?: Course;
}) {
  const days = c ? daysOf(c) : [];
  const v = (x: number | string | null | undefined) => (x == null ? "" : String(x));
  return (
    <>
      <div className="field wide">
        <label>강좌 이름</label>
        <input name="title" defaultValue={c?.title ?? ""} placeholder="대수 (일반선택 · 구 수학Ⅰ)" required />
      </div>
      <div className="field">
        <label>코드</label>
        <input name="code" defaultValue={c?.code ?? ""} placeholder="H2-1" />
      </div>
      <div className="field">
        <label>유형</label>
        <select name="track" defaultValue={c?.track ?? ""}>
          <option value="">—</option>
          {TRACKS.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div className="field">
        <label>분류</label>
        <input name="category" list="category-names" defaultValue={c?.category ?? ""} placeholder="고등" />
      </div>
      <div className="field">
        <label>학년</label>
        <input name="grade" defaultValue={c?.grade ?? ""} placeholder="고2" />
      </div>
      <div className="field">
        <label>과목</label>
        <input name="subject" defaultValue={c?.subject ?? "수학"} />
      </div>
      <div className="field">
        <label>정렬 순서</label>
        <input name="sort_order" type="number" defaultValue={c?.sort_order ?? 0} />
      </div>
      <div className="field wide">
        <label>다루는 단원</label>
        <input name="curriculum" defaultValue={c?.curriculum ?? ""} placeholder="지수함수와 로그함수 · 삼각함수 · 수열" />
      </div>
      <div className="field wide">
        <label>선수 과정</label>
        <input name="prerequisite" defaultValue={c?.prerequisite ?? ""} placeholder="H1-2 수료 또는 배치고사" />
      </div>
      <div className="field wide">
        <label>한 줄 소개</label>
        <input name="summary" defaultValue={c?.summary ?? ""} placeholder="주 2회 3시간 · 총 24시간 · 정원 10명" />
      </div>
      <div className="field wide">
        <label>상세 설명</label>
        <textarea name="description" rows={3} defaultValue={c?.description ?? ""} />
      </div>

      <div className="field">
        <label>회당 시간(시간)</label>
        <input name="hours_per_session" inputMode="decimal" defaultValue={v(c?.hours_per_session)} placeholder="3" />
      </div>
      <div className="field">
        <label>주당 횟수</label>
        <input name="sessions_per_week" inputMode="numeric" defaultValue={v(c?.sessions_per_week)} placeholder="2" />
      </div>
      <div className="field">
        <label>총 시간</label>
        <input name="total_hours" inputMode="decimal" defaultValue={v(c?.total_hours)} placeholder="24" />
      </div>
      <div className="field">
        <label>정원(명)</label>
        <input name="capacity" inputMode="numeric" defaultValue={v(c?.capacity)} placeholder="10" />
      </div>
      <div className="field">
        <label>수강료 안내(원)</label>
        <input name="tuition" inputMode="numeric" defaultValue={v(c?.tuition)} placeholder="560000" />
      </div>
      <div className="field">
        <label>할인가 안내(원)</label>
        <input name="tuition_discount" inputMode="numeric" defaultValue={v(c?.tuition_discount)} placeholder="비우면 정가만" />
      </div>
      <div className="field">
        <label>결제 금액 · 정가(원)</label>
        <input name="price" inputMode="numeric" defaultValue={v(c?.price ?? 0)} placeholder="0이면 무료 수강" />
      </div>
      <div className="field">
        <label>결제 금액 · 할인가(원)</label>
        <input name="sale_price" inputMode="numeric" defaultValue={v(c?.sale_price)} placeholder="비우면 정가로 판매" />
      </div>
      <div className="field">
        <label>강좌 포인트 색</label>
        <input name="accent_color" type="color" defaultValue={c?.accent_color ?? "#9e1e32"} style={{ height: 40, padding: 2 }} />
      </div>
      <div className="field">
        <label>녹화 시청 기간(일)</label>
        <input name="period_days" type="number" min={1} defaultValue={c?.period_days ?? 90} />
      </div>

      <div className="field wide">
        <label>현장 강의 요일</label>
        <div className="pills">
          {WEEKDAYS.map((d) => (
            <label key={d} className="pill">
              <input type="checkbox" name="days" value={d} defaultChecked={days.includes(d)} />
              {d}
            </label>
          ))}
        </div>
      </div>
      <div className="field">
        <label>수업 시간</label>
        <input name="time_text" defaultValue={c?.time_text ?? ""} placeholder="19:00~22:00" />
      </div>
      <div className="field">
        <label>개강일</label>
        <input name="start_date" type="date" defaultValue={c?.start_date ?? ""} />
      </div>
      <div className="field">
        <label>강의실</label>
        <input name="room" defaultValue={c?.room ?? ""} placeholder="2강의실" />
      </div>

      {admin.isOwner && (
        <div className="field">
          <label>담당 선생님</label>
          <select name="teacher_id" defaultValue={c ? c.teacher_id ?? "" : admin.isMaster ? "" : admin.id}>
            <option value="">담당 없음 (원장만 관리)</option>
            {teacherList.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
      )}
      <div className="field checks">
        <label className="chk">
          <input type="checkbox" name="is_published" defaultChecked={c ? c.is_published : false} /> 공개 (강좌표에 보임)
        </label>
        <label className="chk">
          <input type="checkbox" name="is_archived" defaultChecked={c?.is_archived ?? false} /> 지난 강좌 (녹화만 남음)
        </label>
        <label className="chk">
          <input type="checkbox" name="is_free" defaultChecked={c?.is_free ?? false} /> 무료 수강 (결제 없이 바로)
        </label>
        <label className="chk">
          <input type="checkbox" name="is_public" defaultChecked={c?.is_public ?? false} /> 온라인 공개 (비로그인 메인에 노출)
        </label>
      </div>
    </>
  );
}
