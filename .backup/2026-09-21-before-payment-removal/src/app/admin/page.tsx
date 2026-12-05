import Link from "next/link";
import Nav from "./Nav";
import KakaoPanel, { type KakaoRow } from "./KakaoPanel";
import { requireAdmin } from "./actions";
import { db, USING_SUPABASE, type Lecture, type Order } from "@/lib/supabase";
import { ACADEMY, COMPLETE_THRESHOLD, percentOf } from "@/lib/config";
import { LIVE_PAYMENTS } from "@/lib/payments";

export const dynamic = "force-dynamic";

const DONE = COMPLETE_THRESHOLD * 100;

export default async function AdminHome() {
  await requireAdmin();

  const [students, lectures, assigns, prog, total, orders, unanswered] = await Promise.all([
    db.from("students").select("id, name").eq("active", true).order("name"),
    db.from("lectures").select("*").order("lesson_date", { ascending: false }).limit(6),
    db.from("assignments").select("student_id, lecture_id"),
    db.from("progress").select("student_id, lecture_id, watched_sec"),
    db.from("lectures").select("id", { count: "exact", head: true }),
    db.from("orders").select("*"),
    db.from("questions").select("id, answer"),
  ]);

  const roster = (students.data ?? []) as { id: string; name: string }[];
  const cols = ((lectures.data ?? []) as Lecture[]).slice().reverse(); // 왼쪽이 오래된 회차
  const assigned = new Set(
    ((assigns.data ?? []) as any[]).map((a) => `${a.student_id}:${a.lecture_id}`)
  );
  const watched = new Map(
    ((prog.data ?? []) as any[]).map((p) => [`${p.student_id}:${p.lecture_id}`, p.watched_sec])
  );

  const pctOf = (sid: string, l: { id: string; duration_sec: number }) =>
    percentOf(watched.get(`${sid}:${l.id}`) ?? 0, l.duration_sec);

  // 통계 -------------------------------------------------------------
  let sum = 0;
  let n = 0;
  const behindIds = new Set<string>();
  for (const s of roster) {
    for (const l of cols) {
      if (!assigned.has(`${s.id}:${l.id}`)) continue;
      const p = pctOf(s.id, l);
      sum += p;
      n += 1;
      if (p < DONE) behindIds.add(s.id);
    }
  }
  const avg = n ? Math.round(sum / n) : 0;

  // 매출 -------------------------------------------------------------
  const allOrders = (orders.data ?? []) as Order[];
  const paid = allOrders.filter((o) => o.status === "paid");
  const revenue = paid.reduce((s, o) => s + o.amount, 0);
  const refunded = allOrders
    .filter((o) => o.status === "refunded")
    .reduce((s, o) => s + o.refund_amount, 0);
  const thisMonth = paid.filter((o) => {
    const d = new Date(o.paid_at ?? o.created_at);
    const now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  });
  const pendingCount = allOrders.filter((o) => o.status === "pending").length;
  const waiting = ((unanswered.data ?? []) as any[]).filter((q) => !q.answer).length;

  // 학부모 문구용 데이터 ------------------------------------------------
  const kakaoRows: KakaoRow[] = roster
    .filter((s) => behindIds.has(s.id))
    .map((s) => ({
      id: s.id,
      name: s.name,
      items: cols
        .filter((l) => assigned.has(`${s.id}:${l.id}`))
        .map((l) => ({ no: l.lesson_no, title: l.title, pct: pctOf(s.id, l) })),
    }));

  return (
    <>
      <Nav current="home" badge={waiting} />
      <div className="wrap stack">
        {(!USING_SUPABASE || !LIVE_PAYMENTS) && (
          <div className="setup-note">
            <b>설정 안내</b>
            <ul>
              {!USING_SUPABASE && (
                <li>
                  Supabase 환경변수가 없어 <code>.data/db.json</code> 파일에 저장 중입니다.
                  실제 운영 전에 <code>.env.local</code> 에 키를 넣어 주세요.
                </li>
              )}
              {!LIVE_PAYMENTS && (
                <li>
                  포트원 키가 없어 결제가 <b>테스트 모드</b>로 동작합니다.
                  실제 청구는 일어나지 않습니다.
                </li>
              )}
            </ul>
          </div>
        )}

        <div className="tiles">
          <div className="tile">
            <div className="lbl">등록 학생</div>
            <div className="val num">{roster.length}<small>명</small></div>
          </div>
          <div className="tile">
            <div className="lbl">올린 영상</div>
            <div className="val num">{total.count ?? 0}<small>개</small></div>
          </div>
          <div className="tile">
            <div className="lbl">최근 회차 평균 시청률</div>
            <div className="val num">{avg}<small>%</small></div>
          </div>
          <div className={behindIds.size ? "tile alert" : "tile"}>
            <div className="lbl">덜 본 학생</div>
            <div className="val num">{behindIds.size}<small>명</small></div>
          </div>
        </div>

        <div className="tiles">
          <div className="tile">
            <div className="lbl">이번 달 매출</div>
            <div className="val num">{thisMonth.reduce((s, o) => s + o.amount, 0).toLocaleString("ko-KR")}<small>원</small></div>
          </div>
          <div className="tile">
            <div className="lbl">누적 매출</div>
            <div className="val num">{revenue.toLocaleString("ko-KR")}<small>원</small></div>
          </div>
          <div className="tile">
            <div className="lbl">환불</div>
            <div className="val num">{refunded.toLocaleString("ko-KR")}<small>원</small></div>
          </div>
          <div className={pendingCount ? "tile warn" : "tile"}>
            <div className="lbl">미결제 주문</div>
            <div className="val num">{pendingCount}<small>건</small></div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>시청 현황</h2>
            <span className="meta">최근 {cols.length}개 회차</span>
          </div>

          {roster.length === 0 || cols.length === 0 ? (
            <div className="empty">
              <p>
                {roster.length === 0
                  ? "학생을 먼저 등록해 주세요."
                  : "영상을 먼저 올려 주세요."}
              </p>
              <p style={{ marginTop: 10 }}>
                <Link href={roster.length === 0 ? "/admin/students" : "/admin/lectures"} className="btn-link">
                  {roster.length === 0 ? "학생 등록하러 가기 →" : "영상 올리러 가기 →"}
                </Link>
              </p>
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
          <KakaoPanel rows={kakaoRows} academy={ACADEMY} />
        </div>
      </div>
    </>
  );
}
