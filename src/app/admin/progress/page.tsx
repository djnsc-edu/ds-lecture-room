import Link from "next/link";
import Nav from "../Nav";
import KakaoPanel, { type KakaoRow } from "../KakaoPanel";
import { adminScope, courseInScope, lectureInScope, requireAdmin, visibleStudentIds } from "@/lib/teacher";
import { db, pageAll, type Course, type Lecture } from "@/lib/supabase";
import { ACADEMY, COMPLETE_THRESHOLD, percentOf } from "@/lib/config";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

const DONE = COMPLETE_THRESHOLD * 100;

/**
 * 시청 현황 — 학생 × 회차 매트릭스와 학부모 안내 문구.
 * 이 사이트의 존재 이유("누가 봤는지 선생님이 아는 것")가 여기 있습니다.
 * 첫 화면(강좌 현황)에서 강좌를 고르면 ?course= 로 들어오고, 없으면 범위 안 전체 회차 중 최근 8개를 보여 줍니다.
 */
export default async function ProgressPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const admin = await requireAdmin();
  const scope = await adminScope(admin);
  const visible = await visibleStudentIds(scope);
  const { course: courseParam } = await searchParams;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"}`;

  const courseList = (await pageAll<Course>(() => db.from("courses").select("*").order("created_at", { ascending: false })))
    .filter((c) => courseInScope(scope, c.id));
  const selected = courseParam && courseList.some((c) => c.id === courseParam) ? courseParam : null;

  // 회차는 범위 안 것만 읽습니다 (선생님이면 자기 강좌 회차만).
  const myLectures = scope.all
    ? await pageAll<Lecture>(() => db.from("lectures").select("*").order("lesson_date", { ascending: false }))
    : scope.courseIds!.size
      ? await pageAll<Lecture>(() => db.from("lectures").select("*").in("course_id", [...scope.courseIds!]).order("lesson_date", { ascending: false }))
      : [];
  const pool = selected ? myLectures.filter((l) => l.course_id === selected) : myLectures;
  // 강좌를 골랐으면 그 강좌 전 회차, 아니면 최근 8개. 왼쪽이 오래된 회차.
  const cols = (selected ? pool : pool.slice(0, 8)).slice().sort((a, b) => a.lesson_no - b.lesson_no || a.lesson_date.localeCompare(b.lesson_date));
  const colIds = [...new Set(cols.map((l) => l.id))];

  // 배정·시청 기록은 표에 있는 회차 것만. 학생 수백 명 × 회차 수십 개가 돼도 1,000행 상한에 걸리지 않게 나눠 읽습니다.
  const [assignRows, progRows] = await Promise.all([
    colIds.length ? pageAll<{ student_id: string; lecture_id: string }>(() => db.from("assignments").select("student_id, lecture_id").in("lecture_id", colIds)) : Promise.resolve([]),
    colIds.length ? pageAll<{ student_id: string; lecture_id: string; watched_sec: number }>(() => db.from("progress").select("student_id, lecture_id, watched_sec").in("lecture_id", colIds)) : Promise.resolve([]),
  ]);
  const assigned = new Set(assignRows.map((a) => `${a.student_id}:${a.lecture_id}`));
  const assignedAny = [...new Set(assignRows.map((a) => a.student_id))].filter((id) => !visible || visible.has(id));
  // 이 표에 뜨는 학생: 범위 안 학생 중 이 회차들 중 하나라도 배정된 학생
  const roster = assignedAny.length
    ? (await pageAll<{ id: string; name: string; parent_token: string | null }>(() =>
        db.from("students").select("id, name, parent_token").in("id", assignedAny).eq("active", true)
      )).sort((a, b) => a.name.localeCompare(b.name, "ko"))
    : [];
  const watched = new Map(progRows.map((p) => [`${p.student_id}:${p.lecture_id}`, p.watched_sec]));
  const pctOf = (sid: string, l: { id: string; duration_sec: number }) =>
    percentOf(watched.get(`${sid}:${l.id}`) ?? 0, l.duration_sec);

  const behindIds = new Set<string>();
  let sum = 0, n = 0;
  for (const s of roster) {
    for (const l of cols) {
      if (!assigned.has(`${s.id}:${l.id}`)) continue;
      const p = pctOf(s.id, l);
      sum += p; n += 1;
      if (p < DONE) behindIds.add(s.id);
    }
  }
  const avg = n ? Math.round(sum / n) : 0;

  const kakaoRows: KakaoRow[] = roster
    .filter((s) => behindIds.has(s.id))
    .map((s) => ({
      id: s.id,
      name: s.name,
      reportUrl: s.parent_token ? `${origin}/report/${s.parent_token}` : null,
      items: cols
        .filter((l) => assigned.has(`${s.id}:${l.id}`))
        .map((l) => ({ no: l.lesson_no, title: l.title, pct: pctOf(s.id, l) })),
    }));

  const selectedCourse = courseList.find((c) => c.id === selected) ?? null;

  return (
    <>
      <Nav current="progress" />
      <div className="wrap stack">
        <div className="pick" style={{ padding: 0 }}>
          <Link href="/admin/progress" className="pick-link" aria-current={!selected ? "page" : undefined}>최근 회차</Link>
          {courseList.map((c) => (
            <Link
              key={c.id}
              href={`/admin/progress?course=${c.id}`}
              className="pick-link"
              aria-current={selected === c.id ? "page" : undefined}
            >
              {c.title}
            </Link>
          ))}
        </div>

        <div className="tiles">
          <div className="tile">
            <div className="lbl">표에 있는 학생</div>
            <div className="val num">{roster.length}<small>명</small></div>
          </div>
          <div className="tile">
            <div className="lbl">회차</div>
            <div className="val num">{cols.length}<small>개</small></div>
          </div>
          <div className="tile">
            <div className="lbl">평균 시청률</div>
            <div className="val num">{avg}<small>%</small></div>
          </div>
          <div className={behindIds.size ? "tile alert" : "tile"}>
            <div className="lbl">덜 본 학생</div>
            <div className="val num">{behindIds.size}<small>명</small></div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>{selectedCourse ? `${selectedCourse.title} 시청 현황` : "최근 회차 시청 현황"}</h2>
            <span className="meta">
              {selectedCourse ? `전 ${cols.length}회차` : `최근 ${cols.length}개 회차`}
              {selectedCourse && <> · <a href={`/api/export?type=progress&course=${selectedCourse.id}`} className="btn-link">CSV ↓</a></>}
            </span>
          </div>

          {roster.length === 0 || cols.length === 0 ? (
            <div className="empty">
              <p>{cols.length === 0 ? "아직 올린 회차가 없습니다." : "이 회차들에 배정된 학생이 없습니다."}</p>
            </div>
          ) : (
            <>
              <div className="scroll">
                <table className="matrix">
                  <thead>
                    <tr>
                      <th scope="col">학생</th>
                      {cols.map((l) => (
                        <th key={l.id} scope="col">
                          {l.lesson_no}회차
                          <br />
                          {l.lesson_date.slice(5).replace("-", "/")}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((s) => (
                      <tr key={s.id}>
                        <td className="who">{s.name}</td>
                        {cols.map((l) => {
                          if (!assigned.has(`${s.id}:${l.id}`)) {
                            return (
                              <td key={l.id}>
                                <span className="cell c-na">—</span>
                              </td>
                            );
                          }
                          const p = pctOf(s.id, l);
                          const cls = p >= DONE ? "c-done" : p > 0 ? "c-mid" : "c-none";
                          return (
                            <td key={l.id}>
                              <span className={`cell ${cls}`}>{p}%</span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="legend">
                <span><i style={{ background: "var(--accent-soft)" }} />{DONE}% 이상 완료</span>
                <span><i style={{ background: "var(--warn-soft)" }} />보는 중</span>
                <span><i style={{ background: "var(--slate-soft)" }} />미시청</span>
                <span><i style={{ background: "transparent", border: "1px solid var(--line)" }} />배정 안 됨</span>
              </div>
            </>
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>학부모 안내 문구</h2>
            <span className="meta">시청 기록으로 자동 작성</span>
          </div>
          <KakaoPanel rows={kakaoRows} academy={ACADEMY} teacher={admin.isMaster ? null : admin.name} />
        </div>
      </div>
    </>
  );
}
