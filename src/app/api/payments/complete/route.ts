import { db, type Order } from "@/lib/supabase";
import { getSession } from "@/lib/session";
import { LIVE_PAYMENTS, verifyPayment } from "@/lib/payments";
import { fulfillOrder } from "@/lib/enroll";

/**
 * 결제창이 끝난 뒤 브라우저가 부르는 확인 엔드포인트입니다.
 *
 * 브라우저가 보낸 "성공했다"는 말은 신뢰하지 않습니다.
 * 여기서 포트원에 직접 물어보고, 상태가 PAID 이고 금액이 주문과 정확히 같을 때만
 * 수강을 열어 줍니다. 웹훅과 동시에 들어와도 안전하도록 멱등하게 처리합니다.
 */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s || s.role !== "student") {
    return Response.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  }

  let payload: { orderNo?: string; paymentId?: string | null };
  try {
    payload = await req.json();
  } catch {
    return Response.json({ ok: false, message: "잘못된 요청입니다." }, { status: 400 });
  }

  const orderNo = String(payload.orderNo ?? "");
  if (!orderNo) {
    return Response.json({ ok: false, message: "주문번호가 없습니다." }, { status: 400 });
  }

  const { data } = await db.from("orders").select("*").eq("order_no", orderNo).maybeSingle();
  if (!data) return Response.json({ ok: false, message: "주문을 찾을 수 없습니다." }, { status: 404 });

  const order = data as Order;
  if (order.student_id !== s.sid) {
    return Response.json({ ok: false, message: "본인의 주문이 아닙니다." }, { status: 403 });
  }
  if (order.status === "paid") {
    return Response.json({ ok: true, already: true });
  }
  if (order.status !== "pending") {
    return Response.json({ ok: false, message: "결제할 수 없는 주문입니다." }, { status: 409 });
  }

  // ── 테스트 모드 ────────────────────────────────────────────────
  // 포트원 키가 없을 때만 동작합니다. 키가 하나라도 들어오면 이 길은 닫힙니다.
  if (!LIVE_PAYMENTS) {
    const r = await fulfillOrder(order, {
      amount: order.amount,
      method: "테스트",
      receiptUrl: null,
      paidAt: new Date().toISOString(),
      paymentId: `TEST-${order.order_no}`,
      provider: "test",
    });
    if (!r.ok) return Response.json({ ok: false, message: r.message }, { status: 409 });
    return Response.json({ ok: true, test: true });
  }

  // ── 실제 결제 ──────────────────────────────────────────────────
  const paymentId = String(payload.paymentId ?? "");
  if (!paymentId) {
    return Response.json({ ok: false, message: "결제 식별자가 없습니다." }, { status: 400 });
  }
  // 남의 결제건을 갖다 붙이지 못하게 주문번호로 시작하는지 봅니다.
  if (!paymentId.startsWith(order.order_no)) {
    return Response.json({ ok: false, message: "주문과 결제가 맞지 않습니다." }, { status: 400 });
  }

  const v = await verifyPayment(paymentId, order.amount);
  if (!v.ok) {
    await db
      .from("orders")
      .update({ fail_reason: v.reason, updated_at: new Date().toISOString() })
      .eq("id", order.id);
    return Response.json({ ok: false, message: v.reason }, { status: 402 });
  }

  // 포트원에 실어 보낸 customData 까지 한 번 더 맞춰 봅니다.
  const custom = safeCustom(v.raw?.customData);
  if (custom?.orderNo && custom.orderNo !== order.order_no) {
    return Response.json({ ok: false, message: "주문과 결제가 맞지 않습니다." }, { status: 400 });
  }

  const r = await fulfillOrder(order, {
    amount: v.amount,
    method: v.method,
    receiptUrl: v.receiptUrl,
    paidAt: v.paidAt,
    paymentId,
    provider: "portone",
  });
  if (!r.ok) return Response.json({ ok: false, message: r.message }, { status: 409 });

  return Response.json({ ok: true });
}

function safeCustom(raw: unknown): { orderNo?: string } | null {
  if (!raw) return null;
  if (typeof raw === "object") return raw as { orderNo?: string };
  try {
    return JSON.parse(String(raw));
  } catch {
    return null;
  }
}
