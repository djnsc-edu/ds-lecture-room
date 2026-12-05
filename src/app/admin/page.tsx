import Link from "next/link";
import Nav from "./Nav";
import { adminScope, courseInScope, lectureInScope, requireAdmin, visibleStudentIds } from "@/lib/teacher";
import { db, pageAll, USING_SUPABASE, type Course, type Lecture, type Teacher } from "@/lib/supabase";
import { COMPLETE_THRESHOLD, percentOf } from "@/lib/config";

export const dynamic = "force-dynamic";

const DONE = COMPLETE_THRESHOLD * 100;

/**
 * 관리자 첫 화면 — 강좌 현황.
 * 강좌마다 담당·회차·수강생·평균 시청률·덜 본 학생·답변 대기 질문을 한 줄로 보여 주고,
 * 학생 × 회차 표는 "시청 현황" 탭(/admin/progress)으로 넘깁니다.
 */
export default async function AdminHome() {
  const admin = await requireAdmin();
  const scope = await adminScope(admin);
  const visible = await visibleStudentIds(scope);

  // 범위 안 강좌·회차만 읽습니다. 시청률은 강좌별 최근 RECENT 회차 기준 — 전체 누적은 학생이 늘수록 무거워집니다.
  const RECENT = 4;
  const courseList = (await pageAll<Course>(() => db.from("courses").select("*").order("created_at", { ascending: false })))
    .filter((c) => courseInScope(scope, c.id));
  const courseIds = courseList.map((c) => c.id);
  const [myLectures, enrollRows, waitingQs, teachers, students] = await Promise.all([
    scope.all
      ? pageAll<Lecture>(() => db.from("lectures").select("*").order("lesson_date", { ascending: false }))
      : courseIds.length ? pageAll<Lecture>(() => db.from("lectures").select("*").in("course_id", courseIds).order("lesson_date", { ascending: false })) : Promise.resolve([]),
    courseIds.length ? pageAll<{ student_id: string; course_id: string; status: string; expires_at: string | null }>(() => db.from("enrollments").select("student_id, course_id, status, expires_at").in("course_id", courseIds)) : Promise.resolve([]),
    pageAll<{ id: string; lecture_id: string | null }>(() => db.from("questions").select("id, lecture_id").is("answer", null)),
    db.from("teachers").select("id, name"),
    pageAll<{ id: string; active: boolean; student_type: string }>(() => db.from("students").select("id, active, student_type").eq("active", true)),
  ]);
  const teacherName = new Map(((teachers.data ?? []) as Pick<Teacher, "id" | "name">[]).map((t) => [t.id, t.name]));
  const activeStudent = new Set(students.filter((s) => !visible || visible.has(s.id)).map((s) => s.id));
  // "덜 본 학생"·알림은 온라인 전용(online)만 대상입니다. 현강생(live)은 복습용이라 제외 — 시청 기록은 둘 다 그대로 쌓입니다.
  const onlineIds = new Set(students.filter((s) => s.student_type === "online").map((s) => s.id));

  // 강좌마다 최근 회차 몇 개만 골라 그 배정·시청 기록만 읽습니다.
  const recentIds = courseList.flatMap((c) => myLectures.filter((l) => l.course_id === c.id).slice(0, RECENT).map((l) => l.id));
  const [assignRows, progRows] = await Promise.all([
    recentIds.length ? pageAll<{ student_id: string; lecture_id: string }>(() => db.from("assignments").select("student_id, lecture_id").in("lecture_id", recentIds)) : Promise.resolve([]),
    recentIds.length ? pageAll<{ student_id: string; lecture_id: string; watched_sec: number }>(() => db.from("progress").select("student_id, lecture_id, watched_sec").in("lecture_id", recentIds)) : Promise.resolve([]),
  ]);
  const watched = new Map(progRows.map((p) => [`${p.student_id}:${p.lecture_id}`, p.watched_sec]));
  const assignList = assignRows.filter((a) => activeStudent.has(a.student_id));
  const questionList = waitingQs.map((q) => ({ ...q, answer: null as string | null }));
  const activeEnroll = enrollRows.filter(
    (e) => e.status === "active" && activeStudent.has(e.student_id) &&
      (!e.expires_at || new Date(e.expires_at).getTime() > Date.now())
  );

  const rows = courseList.map((c) => {
    const all = myLectures.filter((l) => l.course_id === c.id);
    const ls = all.slice(0, RECENT); // 시청률 계산용 최근 회차
    const lids = new Set(all.map((l) => l.id));
    const enrolled = activeEnroll.filter((e) => e.course_id === c.id).length;

    let sum = 0, n = 0;
    const behind = new Set<string>();
    const watchers = new Set<string>();
    for (const a of assignList) {
      const l = ls.find((x) => x.id === a.lecture_id);
      if (!l) continue;
      watchers.add(a.student_id);
      const p = percentOf(watched.get(`${a.student_id}:${l.id}`) ?? 0, l.duration_sec);
      sum += p; n += 1;
      if (p < DONE && onlineIds.has(a.student_id)) behind.add(a.student_id);
    }
    const waiting = questionList.filter((q) => !q.answer && q.lecture_id && lids.has(q.lecture_id)).length;
    const latest = all[0] ?? null;

    return {
      course: c,
      teacher: c.teacher_id ? teacherName.get(c.teacher_id) ?? null : null,
      lectures: all.length,
      latest,
      enrolled,
      watchers: watchers.size,
      avg: n ? Math.round(sum / n) : null,
      behind: behind.size,
      waiting,
    };
  });

  // 강좌 없이 개별 배정만 된 회차 (원장만 보게 됨)
  const loose = myLectures.filter((l) => !l.course_id);

  const totals = {
    courses: rows.length,
    published: rows.filter((r) => r.course.is_published).length,
    lectures: myLectures.length,
    students: activeStudent.size,
    waiting: questionList.filter((q) => !q.answer && lectureInScope(scope, q.lecture_id)).length,
  };

  return (
    <>
      <Nav current="home" badge={totals.waiting} />
      <div className="wrap stack">
        {!USING_SUPABASE && (
          <div className="setup-note">
            <b>설정 안내</b>
            <ul>
              <li>
                Supabase 환경변수가 없어 <code>.data/db.json</code> 파일에 저장 중입니다.
                실제 운영 전에 <code>.env.local</code> 에 키를 넣어 주세요.
              </li>
            </ul>
          </div>
        )}

        <div className="tiles">
          <div className="tile">
            <div className="lbl">개설 강좌</div>
            <div className="val num">{totals.courses}<small>개 · 공개 {totals.published}</small></div>
          </div>
          <div className="tile">
            <div className="lbl">올린 회차</div>
            <div className="val num">{totals.lectures}<small>개</small></div>
          </div>
          <div className="tile">
            <div className="lbl">{admin.isOwner ? "등록 학생" : "내 학생"}</div>
            <div className="val num">{totals.students}<small>명</small></div>
          </div>
          <div className={totals.waiting ? "tile warn" : "tile"}>
            <div className="lbl">답변 대기 질문</div>
            <div className="val num">{totals.waiting}<small>개</small></div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>강좌 현황</h2>
            <span className="meta">{admin.isOwner ? "학원 전체" : `${admin.name} 선생님 담당`} · {rows.length}개</span>
          </div>

          {rows.length === 0 ? (
            <div className="empty">
              <p>{admin.isOwner ? "아직 개설한 강좌가 없습니다." : "담당으로 지정된 강좌가 없습니다. 원장님께 말씀해 주세요."}</p>
              {admin.isOwner && (
                <p style={{ marginTop: 10 }}>
                  <Link href="/admin/courses" className="btn-link">강좌 만들러 가기 →</Link>
                </p>
              )}
            </div>
          ) : (
            <div className="scroll">
              <table className="matrix status">
                <thead>
                  <tr>
                    <th scope="col">강좌</th>
                    <th scope="col">담당</th>
                    <th scope="col">회차</th>
                    <th scope="col">최근 수업</th>
                    <th scope="col">수강생</th>
                    <th scope="col">최근 {RECENT}회차 시청률</th>
                    <th scope="col">덜 본 학생</th>
                    <th scope="col">질문 대기</th>
                    <th scope="col"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.course.id}>
                      <td className="who">
                        <Link href={`/courses/${r.course.slug}`} className="btn-link">{r.course.title}</Link>
                        {!r.course.is_published && <span className="tiny" style={{ marginLeft: 6 }}>비공개</span>}
                      </td>
                      <td>{r.teacher ? `${r.teacher} 선생님` : <span className="tiny">원장 관리</span>}</td>
                      <td className="num">{r.lectures}</td>
                      <td className="num">{r.latest ? `${r.latest.lesson_no}회차 · ${r.latest.lesson_date.slice(5).replace("-", "/")}` : "—"}</td>
                      <td className="num">{r.enrolled}명{r.watchers > r.enrolled ? ` (+${r.watchers - r.enrolled} 개별)` : ""}</td>
                      <td>
                        {r.avg == null ? (
                          <span className="cell c-na">—</span>
                        ) : (
                          <span className={`cell ${r.avg >= DONE ? "c-done" : r.avg > 0 ? "c-mid" : "c-none"}`}>{r.avg}%</span>
                        )}
                      </td>
                      <td>{r.behind ? <span className="cell c-mid">{r.behind}명</span> : <span className="cell c-na">0</span>}</td>
                      <td>{r.waiting ? <span className="cell c-none">{r.waiting}개</span> : <span className="cell c-na">0</span>}</td>
                      <td>
                        <Link href={`/admin/progress?course=${r.course.id}`} className="btn-link">시청 현황 →</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {loose.length > 0 && (
          <div className="panel">
            <div className="panel-head">
              <h2>강좌 없이 개별 배정된 회차</h2>
              <span className="meta">{loose.length}개 · 영상 메뉴에서 강좌를 지정할 수 있습니다</span>
            </div>
            <div className="mini-list" style={{ padding: "12px 18px" }}>
              {loose.map((l) => (
                <span key={l.id} className="mini"><b className="num">{l.lesson_no}</b> {l.title}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
