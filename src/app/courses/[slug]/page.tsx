import Link from "next/link";
import { notFound } from "next/navigation";
import SiteHeader from "../../SiteHeader";
import { currentStudent } from "@/lib/student";
import { db, type Attendance, type Course, type Lecture, type Material, type Session, type Task, type TaskSubmission } from "@/lib/supabase";
import { daysLeft, fmtDate, fmtDateTime, materialHref, materialLabel, materialAction, materialLinkProps, priceOf, won, showAcademicFeatures, COMPLETE_THRESHOLD } from "@/lib/config";
import { scheduleLine, scheduleText } from "@/lib/catalog";
import { ATTENDANCE_LABEL, TASK_LABEL, taskState } from "@/lib/lms";
import { startEnroll } from "../actions";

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
  if (!course) notFound();
  const c = course as Course;
  // 비로그인은 공개(is_public) 강좌만 볼 수 있습니다. 비공개 강좌는 주소로도 열리지 않습니다.
  if (!me && !c.is_public) notFound();

  const [{ data: lectures }, { data: materials }, teacherRes, enrollRes, { data: sessions }, { data: tasks }] = await Promise.all([
    db.from("lectures").select("*").eq("course_id", c.id).order("lesson_no"),
    db.from("materials").select("*").eq("course_id", c.id),
    c.teacher_id
      ? db.from("teachers").select("name").eq("id", c.teacher_id).maybeSingle()
      : Promise.resolve({ data: null }),
    me
      ? db.from("enrollments").select("*").eq("student_id", me.id).eq("course_id", c.id).maybeSingle()
      : Promise.resolve({ data: null }),
    db.from("sessions").select("*").eq("course_id", c.id).order("session_date"),
    db.from("tasks").select("*").eq("course_id", c.id).order("created_at", { ascending: false }),
  ]);

  const list = (lectures ?? []) as Lecture[];
  const sessionList = (sessions ?? []) as Session[];
  const taskList = (tasks ?? []) as Task[];
  // 내 출석·제출 (로그인했을 때만)
  const [{ data: myAtt }, { data: mySubs }] = await Promise.all([
    me && sessionList.length
      ? db.from("attendance").select("*").eq("student_id", me.id).in("session_id", sessionList.map((s) => s.id))
      : Promise.resolve({ data: [] }),
    me && taskList.length
      ? db.from("task_submissions").select("*").eq("student_id", me.id).in("task_id", taskList.map((t) => t.id))
      : Promise.resolve({ data: [] }),
  ]);
  const attBySession = new Map(((myAtt ?? []) as Attendance[]).map((a) => [a.session_id, a]));
  const subByTask = new Map(((mySubs ?? []) as TaskSubmission[]).map((s) => [s.task_id, s]));
  // 내 시청 기록 — 회차 목록에 시청 상태(이어보기/완료/미시청)를 보여 줍니다. 시청률 숫자는 학생에게 안 보입니다.
  const { data: myProg } = me && list.length
    ? await db.from("progress").select("lecture_id, watched_sec").eq("student_id", me.id).in("lecture_id", list.map((l) => l.id))
    : { data: [] };
  const watchedOf = new Map(((myProg ?? []) as { lecture_id: string; watched_sec: number }[]).map((p) => [p.lecture_id, p.watched_sec]));
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = sessionList.filter((s) => s.session_date >= today).slice(0, 4);
  const past = sessionList.filter((s) => s.session_date < today);
  // 회차를 단원으로 묶기 (단원 없는 회차는 "기타"가 아니라 그냥 순서대로)
  const units: { name: string | null; lectures: Lecture[] }[] = [];
  for (const l of list) {
    const last = units[units.length - 1];
    if (last && last.name === (l.unit ?? null)) last.lectures.push(l);
    else units.push({ name: l.unit ?? null, lectures: [l] });
  }
  const files = (materials ?? []) as Material[];
  const teacher = (teacherRes?.data ?? null) as { name: string } | null;
  const enrollment = (enrollRes?.data ?? null) as { status: string; expires_at: string | null } | null;

  const active =
    enrollment?.status === "active" &&
    (!enrollment.expires_at || new Date(enrollment.expires_at).getTime() > Date.now());

  // 로그인 학생도 공개·공개됨·수강 중 중 하나가 아니면 열어 주지 않습니다.
  if (me && !c.is_public && !c.is_published && !active) notFound();

  const totalMin = Math.round(list.reduce((s, l) => s + l.duration_sec, 0) / 60);
  const left = active ? daysLeft(enrollment?.expires_at ?? null) : null;
  // 온라인 수강신청·결제 금액 (안내용 tuition 과 별개 — priceOf 가 실제 결제 기준)
  const price = priceOf(c);

  return (
    <>
      <SiteHeader student={me} current="courses" />

      <div className="wrap stack">
        <Link href="/courses" className="back">← 강좌 목록</Link>

        <div className="course">
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="card-tags" style={{ marginBottom: 8 }}>
              {c.code && <span className="tag on-board num">{c.code}</span>}
              {c.track && <span className="tag on-board">{c.track}</span>}
              {c.grade && <span className="tag on-board">{c.grade}</span>}
              {!c.is_published && <span className="tag on-board">비공개</span>}
              {c.is_archived && <span className="tag on-board">지난 강좌</span>}
              {teacher && <span className="tag on-board">{teacher.name} 선생님</span>}
            </div>
            <h1>{c.title}</h1>
            {(c.curriculum || c.summary) && <p className="when">{c.curriculum ?? c.summary}</p>}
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

            {showAcademicFeatures && sessionList.length > 0 && (
              <div className="panel">
                <div className="panel-head">
                  <h2>수업 일정</h2>
                  <span className="meta">{past.length}회 진행 · {sessionList.length - past.length}회 남음</span>
                </div>
                {upcoming.length === 0 ? (
                  <p className="empty" style={{ padding: "18px" }}>예정된 수업이 없습니다.</p>
                ) : (
                  upcoming.map((s) => (
                    <div key={s.id} className="lesson" style={{ gridTemplateColumns: "44px 1fr auto" }}>
                      <span className="lesson-no num">{s.session_no}</span>
                      <span>
                        <span className="lesson-title">{s.topic || `${s.session_no}회 수업`}</span>
                        <span className="lesson-meta">
                          <span>{fmtDate(s.session_date)}</span>
                          {s.start_time && (<><i className="dot" /><span className="num">{s.start_time}{s.end_time ? `~${s.end_time}` : ""}</span></>)}
                          {s.room && (<><i className="dot" /><span>{s.room}</span></>)}
                        </span>
                      </span>
                      {s.zoom_url && active ? (
                        <a className="ghost-btn" href={s.zoom_url} target="_blank" rel="noreferrer">접속 ↗</a>
                      ) : s.session_date === today ? (
                        <span className="badge b-new">오늘</span>
                      ) : null}
                    </div>
                  ))
                )}
                {me && past.length > 0 && (
                  <p className="ask-note">
                    지난 수업 출석:{" "}
                    {past.slice(-6).map((s) => {
                      const a = attBySession.get(s.id);
                      return <span key={s.id} className={`att-dot ${a?.status ?? "none"}`} title={`${fmtDate(s.session_date)} ${a ? ATTENDANCE_LABEL[a.status] : "미체크"}`}>{s.session_no}</span>;
                    })}
                    {" "}<Link href="/grades" className="btn-link">전체 보기 →</Link>
                  </p>
                )}
              </div>
            )}

            {showAcademicFeatures && me && taskList.length > 0 && (
              <div className="panel">
                <div className="panel-head">
                  <h2>과제</h2>
                  <Link href="/assignments" className="btn-link">제출하러 가기 →</Link>
                </div>
                {taskList.slice(0, 5).map((t) => {
                  const st = taskState(t, subByTask.get(t.id));
                  return (
                    <div key={t.id} className="lesson" style={{ gridTemplateColumns: "1fr auto" }}>
                      <span>
                        <span className="lesson-title">{t.title}</span>
                        <span className="lesson-meta">{t.due_at && <span>{fmtDateTime(t.due_at)}까지</span>}</span>
                      </span>
                      <span className={`badge ${st === "graded" ? "b-done" : st === "submitted" ? "b-mid" : st === "missed" ? "b-none" : "b-new"}`}>{TASK_LABEL[st]}</span>
                    </div>
                  );
                })}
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
                units.map((u, ui) => (
                  <div key={ui}>
                    {u.name && <div className="unit-head">{u.name}</div>}
                    {u.lectures.map((l) => {
                  const open = active;
                  const watched = watchedOf.get(l.id) ?? 0;
                  const done = l.duration_sec > 0 && watched >= l.duration_sec * COMPLETE_THRESHOLD;
                  const [statusLabel, statusClass] = done
                    ? ["완료", "b-done"]
                    : watched > 0 ? ["이어보기", "b-new"] : ["미시청", "b-none"];
                  const inner = (
                    <>
                      <span className="thumb-sm">
                        {l.thumbnail_url ? <img src={l.thumbnail_url} alt="" /> : <span className="pub-thumb-empty" aria-hidden />}
                      </span>
                      <span className="lesson-no num">{l.lesson_no}</span>
                      <span>
                        <span className="lesson-title">{l.title}</span>
                        <span className="lesson-meta">
                          <span>{fmtDate(l.lesson_date)}</span>
                          <i className="dot" />
                          <span className="num">{Math.round(l.duration_sec / 60)}분</span>
                        </span>
                      </span>
                      {open ? (
                        <span className={`badge ${statusClass}`}>{statusLabel}</span>
                      ) : (
                        <span className="badge b-none">🔒 수강 전</span>
                      )}
                    </>
                  );
                  return open && me ? (
                    <Link key={l.id} href={`/lecture/${l.id}`} className="lesson" style={{ gridTemplateColumns: "64px 34px 1fr auto" }}>{inner}</Link>
                  ) : (
                    <div key={l.id} className="lesson locked" style={{ gridTemplateColumns: "64px 34px 1fr auto" }}>{inner}</div>
                  );
                    })}
                  </div>
                ))
              )}
            </div>

            {files.length > 0 && (
              <div className="panel">
                <div className="panel-head">
                  <h2>수업 자료</h2>
                  {active && <Link href={`/courses/${c.slug}/files`} className="btn-link">자료실 →</Link>}
                </div>
                {active ? (
                  files.map((f) => (
                    <div key={f.id} className="lesson" style={{ gridTemplateColumns: "1fr auto" }}>
                      <span className="lesson-title">{f.title}</span>
                      <a className="ghost-btn" href={materialHref(f)} {...materialLinkProps(f)}>
                        {materialLabel(f)} {materialAction(f)}
                      </a>
                    </div>
                  ))
                ) : (
                  <div className="lesson locked" style={{ gridTemplateColumns: "1fr auto" }}>
                    <span className="lesson-title">수업 자료 {files.length}개</span>
                    <span className="badge b-none">🔒 수강 후 이용</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <aside className="sticky-side">
            <div className="panel">
              <div className="panel-head"><h2>수강 안내</h2></div>

              <dl className="side-list">
                {showAcademicFeatures && scheduleLine(c) && (
                  <div className="kv">
                    <dt>현강 시간</dt>
                    <dd>{scheduleLine(c)}{c.room ? ` · ${c.room}` : ""}</dd>
                  </div>
                )}
                {showAcademicFeatures && c.start_date && (
                  <div className="kv">
                    <dt>개강</dt>
                    <dd>{fmtDate(c.start_date)}</dd>
                  </div>
                )}
                {showAcademicFeatures && scheduleText(c) && (
                  <div className="kv">
                    <dt>수업 시간</dt>
                    <dd>{scheduleText(c)}</dd>
                  </div>
                )}
                {c.prerequisite && (
                  <div className="kv">
                    <dt>선수 과정</dt>
                    <dd>{c.prerequisite}</dd>
                  </div>
                )}
                {c.capacity != null && (
                  <div className="kv">
                    <dt>정원</dt>
                    <dd className="num">{c.capacity}명</dd>
                  </div>
                )}
                {c.tuition != null && (
                  <div className="kv">
                    <dt>수강료 안내</dt>
                    <dd className="num">
                      {c.tuition_discount != null && c.tuition_discount < c.tuition
                        ? <><s style={{ color: "var(--muted)", fontWeight: 400, marginRight: 6 }}>{won(c.tuition)}</s>{won(c.tuition_discount)}</>
                        : won(c.tuition)}
                    </dd>
                  </div>
                )}
                <div className="kv">
                  <dt>수강료</dt>
                  <dd>
                    {price === 0 ? (
                      <b className="free">무료</b>
                    ) : (
                      <span className="price">
                        {c.sale_price != null && c.sale_price < c.price && (
                          <s className="num" style={{ color: "var(--muted)", fontWeight: 400, marginRight: 6 }}>{won(c.price)}</s>
                        )}
                        <b className="num">{won(price)}</b>
                      </span>
                    )}
                  </dd>
                </div>
                <div className="kv">
                  <dt>녹화 시청 기간</dt>
                  <dd className="num">{c.period_days}일</dd>
                </div>
                <div className="kv">
                  <dt>회차</dt>
                  <dd className="num">{list.length}개</dd>
                </div>
                {teacher && (
                  <div className="kv">
                    <dt>담당</dt>
                    <dd>{teacher.name} 선생님</dd>
                  </div>
                )}
                <div className="kv">
                  <dt>자료실</dt>
                  <dd><Link href={`/courses/${c.slug}/files`} className="btn-link">전체 자료 보기 →</Link></dd>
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
                    <p className="hint">처음이시면 <Link href="/signup" className="btn-link">수강 신청서 작성</Link></p>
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
