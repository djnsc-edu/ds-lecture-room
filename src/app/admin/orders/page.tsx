import Nav from "../Nav";
import {
  refundOrder,
  cancelOrder,
  markPaidManually,
  addCoupon,
  toggleCoupon,
} from "../actions";
import { requireOwner } from "@/lib/teacher";
import { db, type Coupon, type Course, type Order, type Student } from "@/lib/supabase";
import { ORDER_LABEL, fmtDateTime, won } from "@/lib/config";
import { LIVE_PAYMENTS } from "@/lib/payments";

export const dynamic = "force-dynamic";

export default async function AdminOrders() {
  await requireOwner();

  const [{ data: orders }, { data: students }, { data: courses }, { data: coupons }] =
    await Promise.all([
      db.from("orders").select("*").order("created_at", { ascending: false }),
      db.from("students").select("id, name, phone, parent_phone"),
      db.from("courses").select("id, title"),
      db.from("coupons").select("*").order("created_at", { ascending: false }),
    ]);

  const list = (orders ?? []) as Order[];
  const nameOf = new Map(((students ?? []) as Student[]).map((s) => [s.id, s.name]));
  const phoneOf = new Map(((students ?? []) as Student[]).map((s) => [s.id, s.phone]));
  const courseList = (courses ?? []) as Pick<Course, "id" | "title">[];
  const couponList = (coupons ?? []) as Coupon[];

  const paid = list.filter((o) => o.status === "paid");
  const revenue = paid.reduce((s, o) => s + o.amount, 0);
  const refunded = list.filter((o) => o.status === "refunded");

  return (
    <>
      <Nav current="orders" />
      <div className="wrap stack">
        <div className="tiles">
          <div className="tile">
            <div className="lbl">결제 완료</div>
            <div className="val num">{paid.length}<small>건</small></div>
          </div>
          <div className="tile">
            <div className="lbl">누적 매출</div>
            <div className="val num">{revenue.toLocaleString("ko-KR")}<small>원</small></div>
          </div>
          <div className="tile">
            <div className="lbl">환불</div>
            <div className="val num">{refunded.length}<small>건</small></div>
          </div>
          <div className="tile">
            <div className="lbl">결제 연동</div>
            <div className="val" style={{ fontSize: 19.5 }}>
              {LIVE_PAYMENTS ? "포트원 연결됨" : "테스트 모드"}
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>주문 내역</h2>
            <span className="meta">{list.length}건</span>
          </div>

          {list.length === 0 ? (
            <p className="empty">아직 결제 내역이 없습니다.</p>
          ) : (
            <div className="scroll">
              <table className="matrix orders">
                <thead>
                  <tr>
                    <th scope="col">주문번호 · 일시</th>
                    <th scope="col">학생</th>
                    <th scope="col">강좌</th>
                    <th scope="col">금액</th>
                    <th scope="col">수단</th>
                    <th scope="col">상태</th>
                    <th scope="col"> </th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((o) => (
                    <tr key={o.id}>
                      <td className="who">
                        <span className="num">{o.order_no}</span>
                        <br />
                        <span className="tiny">{fmtDateTime(o.paid_at ?? o.created_at)}</span>
                      </td>
                      <td>
                        {nameOf.get(o.student_id) ?? "—"}
                        {phoneOf.get(o.student_id) && (
                          <>
                            <br />
                            <span className="tiny num">{phoneOf.get(o.student_id)}</span>
                          </>
                        )}
                      </td>
                      <td style={{ textAlign: "left" }}>{o.course_title}</td>
                      <td className="num">
                        {won(o.amount)}
                        {o.discount > 0 && (
                          <>
                            <br />
                            <span className="tiny">쿠폰 -{won(o.discount)}</span>
                          </>
                        )}
                      </td>
                      <td className="tiny">{o.pay_method ?? "—"}</td>
                      <td>
                        <span
                          className={
                            o.status === "paid"
                              ? "cell c-done"
                              : o.status === "pending"
                              ? "cell c-mid"
                              : "cell c-none"
                          }
                          style={{ minWidth: 64 }}
                        >
                          {ORDER_LABEL[o.status] ?? o.status}
                        </span>
                      </td>
                      <td>
                        <div className="row-actions">
                          {o.status === "pending" && (
                            <>
                              <form action={markPaidManually}>
                                <input type="hidden" name="id" value={o.id} />
                                <button className="ghost-btn" type="submit">입금 확인</button>
                              </form>
                              <form action={cancelOrder}>
                                <input type="hidden" name="id" value={o.id} />
                                <button className="ghost-btn" type="submit">취소</button>
                              </form>
                            </>
                          )}
                          {o.status === "paid" && (
                            <form action={refundOrder}>
                              <input type="hidden" name="id" value={o.id} />
                              <input type="hidden" name="reason" value="학생 요청" />
                              <button className="ghost-btn danger" type="submit">환불</button>
                            </form>
                          )}
                          {o.receipt_url && (
                            <a className="ghost-btn" href={o.receipt_url} target="_blank" rel="noreferrer">
                              영수증
                            </a>
                          )}
                        </div>
                        {o.fail_reason && <p className="tiny mark-text">{o.fail_reason}</p>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="legend" style={{ display: "block" }}>
            <b>환불</b>을 누르면 포트원 결제도 함께 취소되고 그 강좌의 수강이 닫힙니다.
            시청 기록은 지우지 않습니다.
          </p>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>쿠폰</h2>
            <span className="meta">{couponList.length}개</span>
          </div>

          <form action={addCoupon} className="form">
            <div className="field">
              <label htmlFor="code">쿠폰 번호</label>
              <input id="code" name="code" placeholder="FIRST10" required />
            </div>
            <div className="field">
              <label htmlFor="kind">할인 방식</label>
              <select id="kind" name="kind" defaultValue="percent">
                <option value="percent">퍼센트 (%)</option>
                <option value="amount">금액 (원)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="value">할인 값</label>
              <input id="value" name="value" inputMode="numeric" placeholder="10" required />
            </div>
            <div className="field">
              <label htmlFor="c_course">적용 강좌</label>
              <select id="c_course" name="course_id" defaultValue="">
                <option value="">전체 강좌</option>
                {courseList.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="max_uses">사용 횟수 제한</label>
              <input id="max_uses" name="max_uses" type="number" min={0} placeholder="비우면 무제한" />
            </div>
            <div className="field">
              <label htmlFor="expires_at">사용 기한</label>
              <input id="expires_at" name="expires_at" type="date" />
            </div>
            <div className="wide">
              <button className="btn" type="submit">쿠폰 만들기</button>
            </div>
          </form>

          {couponList.length > 0 && (
            <div className="scroll">
              <table className="matrix" style={{ minWidth: 560 }}>
                <thead>
                  <tr>
                    <th scope="col">번호</th>
                    <th scope="col">할인</th>
                    <th scope="col">사용</th>
                    <th scope="col">기한</th>
                    <th scope="col">상태</th>
                    <th scope="col"> </th>
                  </tr>
                </thead>
                <tbody>
                  {couponList.map((c) => (
                    <tr key={c.id} style={{ opacity: c.active ? 1 : 0.45 }}>
                      <td className="who num">{c.code}</td>
                      <td className="num">
                        {c.kind === "percent" ? `${c.value}%` : won(c.value)}
                      </td>
                      <td className="num">
                        {c.used_count}
                        {c.max_uses != null ? ` / ${c.max_uses}` : ""}
                      </td>
                      <td className="tiny">{c.expires_at ?? "무제한"}</td>
                      <td className="tiny">{c.active ? "사용 중" : "중지"}</td>
                      <td>
                        <form action={toggleCoupon} style={{ display: "flex", justifyContent: "flex-end", paddingRight: 14 }}>
                          <input type="hidden" name="id" value={c.id} />
                          <input type="hidden" name="active" value={String(c.active)} />
                          <button className="ghost-btn" type="submit">
                            {c.active ? "중지" : "다시 사용"}
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
