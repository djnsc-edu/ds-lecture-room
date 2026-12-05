import Link from "next/link";
import SiteHeader from "../SiteHeader";
import { requireStudent } from "@/lib/student";
import { db, type Order } from "@/lib/supabase";
import { ORDER_LABEL, fmtDateTime, won } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ paid?: string }>;
}) {
  const me = await requireStudent("/orders");
  const { paid } = await searchParams;

  const { data } = await db
    .from("orders")
    .select("*")
    .eq("student_id", me.id)
    .order("created_at", { ascending: false });

  const orders = (data ?? []) as Order[];

  return (
    <>
      <SiteHeader student={me} current="orders" />

      <div className="wrap stack narrow">
        {paid && (
          <div className="done-banner">
            <b>결제가 완료되었습니다.</b>
            <span>이제 바로 시청하실 수 있습니다.</span>
            <Link href="/" className="btn">내 강의실로 가기</Link>
          </div>
        )}

        <div className="page-head">
          <h1>결제 내역</h1>
          <p>영수증이 필요하시면 선생님께 말씀해 주세요.</p>
        </div>

        <div className="panel">
          {orders.length === 0 ? (
            <p className="empty">결제 내역이 없습니다.</p>
          ) : (
            orders.map((o) => (
              <div key={o.id} className="order-row">
                <div style={{ flex: 1, minWidth: 190 }}>
                  <div className="lesson-title">{o.course_title}</div>
                  <div className="lesson-meta">
                    <span className="num">{o.order_no}</span>
                    <i className="dot" />
                    <span>{fmtDateTime(o.paid_at ?? o.created_at)}</span>
                    {o.pay_method && (<><i className="dot" /><span>{o.pay_method}</span></>)}
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <div className="num" style={{ fontWeight: 600 }}>{won(o.amount)}</div>
                  {o.discount > 0 && (
                    <div className="lesson-meta" style={{ justifyContent: "flex-end" }}>
                      <span className="num">쿠폰 -{won(o.discount)}</span>
                    </div>
                  )}
                </div>

                <span
                  className={
                    o.status === "paid"
                      ? "badge b-done"
                      : o.status === "pending"
                      ? "badge b-mid"
                      : "badge b-none"
                  }
                >
                  {ORDER_LABEL[o.status] ?? o.status}
                </span>

                {o.status === "pending" && (
                  <Link href={`/checkout/${o.order_no}`} className="ghost-btn">이어서 결제</Link>
                )}
                {o.receipt_url && (
                  <a className="ghost-btn" href={o.receipt_url} target="_blank" rel="noreferrer">
                    영수증
                  </a>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
