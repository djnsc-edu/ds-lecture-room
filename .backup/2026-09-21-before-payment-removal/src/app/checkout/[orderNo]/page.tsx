import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import SiteHeader from "../../SiteHeader";
import PayBox from "./PayBox";
import { abandonOrder, applyCoupon } from "./actions";
import { requireStudent } from "@/lib/student";
import { db, type Course, type Order } from "@/lib/supabase";
import { won } from "@/lib/config";
import { LIVE_PAYMENTS, PORTONE_CHANNEL_KEY, PORTONE_STORE_ID } from "@/lib/payments";

export const dynamic = "force-dynamic";

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ orderNo: string }>;
}) {
  const { orderNo } = await params;
  const me = await requireStudent(`/checkout/${orderNo}`);

  const { data } = await db.from("orders").select("*").eq("order_no", orderNo).maybeSingle();
  if (!data) notFound();
  const order = data as Order;

  // 남의 주문은 열어 볼 수 없습니다.
  if (order.student_id !== me.id) notFound();
  if (order.status === "paid") redirect(`/orders?paid=${orderNo}`);
  if (order.status !== "pending") redirect("/orders");

  const { data: courseRow } = await db
    .from("courses")
    .select("*")
    .eq("id", order.course_id)
    .maybeSingle();
  const course = courseRow as Course | null;

  return (
    <>
      <SiteHeader student={me} />

      <div className="wrap stack narrow">
        <div className="page-head">
          <h1>결제</h1>
          <p>주문번호 <span className="num">{order.order_no}</span></p>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>{order.course_title}</h2>
            {course && <span className="meta">{course.period_days}일 수강</span>}
          </div>

          <dl className="side-list">
            <div className="kv">
              <dt>수강생</dt>
              <dd>{me.name}</dd>
            </div>
            <div className="kv">
              <dt>정가</dt>
              <dd className="num">{won(order.list_price)}</dd>
            </div>
            {order.discount > 0 && (
              <div className="kv">
                <dt>쿠폰 할인 {order.coupon_code && `(${order.coupon_code})`}</dt>
                <dd className="num mark-text">-{won(order.discount)}</dd>
              </div>
            )}
            <div className="kv total">
              <dt>결제 금액</dt>
              <dd className="num">{won(order.amount)}</dd>
            </div>
          </dl>

          <form action={applyCoupon} className="coupon-row">
            <input type="hidden" name="order_no" value={order.order_no} />
            <input
              name="coupon"
              placeholder="쿠폰 번호 (없으면 비워 두세요)"
              defaultValue={order.coupon_code ?? ""}
              autoComplete="off"
            />
            <button className="ghost-btn" type="submit">적용</button>
          </form>
          {order.fail_reason && <p className="err">{order.fail_reason}</p>}

          <div style={{ padding: "4px 18px 18px" }}>
            <PayBox
              orderNo={order.order_no}
              orderName={order.course_title}
              amount={order.amount}
              buyerName={me.name}
              buyerPhone={me.phone}
              live={LIVE_PAYMENTS}
              storeId={PORTONE_STORE_ID}
              channelKey={PORTONE_CHANNEL_KEY}
            />
          </div>

          <div className="copy-row" style={{ justifyContent: "space-between" }}>
            <form action={abandonOrder}>
              <input type="hidden" name="order_no" value={order.order_no} />
              <button className="ghost-btn" type="submit">결제 그만두기</button>
            </form>
            <Link href="/courses" className="btn-link">다른 강좌 보기</Link>
          </div>
        </div>

        <p className="fineprint">
          결제 후 <b>7일 이내</b>이고 수강한 회차가 없으면 전액 환불됩니다.
          그 이후에는 남은 기간만큼 정산해 드립니다. 환불은 선생님께 말씀해 주세요.
        </p>
      </div>
    </>
  );
}
