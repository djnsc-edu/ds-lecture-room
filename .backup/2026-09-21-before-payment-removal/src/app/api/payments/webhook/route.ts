import { db, type Order } from "@/lib/supabase";
import { verifyPayment, verifyWebhook, PORTONE_WEBHOOK_SECRET } from "@/lib/payments";
import { fulfillOrder, markRefunded } from "@/lib/enroll";

/**
 * 포트원 웹훅.
 *
 * 학생이 결제창을 닫아 버리거나 네트워크가 끊겨서 /api/payments/complete 가
 * 불리지 못한 경우를 받아 냅니다. 가상계좌 입금도 이쪽으로 옵니다.
 *
 * 포트원 관리자 콘솔 > 웹훅에 아래 주소를 등록하세요.
 *   https://내도메인/api/payments/webhook
 *
 * 서명 검증에 실패하면 아무 일도 하지 않습니다.
 */
export async function POST(req: Request) {
  const raw = await req.text();

  if (!PORTONE_WEBHOOK_SECRET) {
    return Response.json({ ok: false, message: "웹훅 시크릿이 설정되지 않았습니다." }, { status: 503 });
  }

  const valid = verifyWebhook(raw, {
    id: req.headers.get("webhook-id"),
    timestamp: req.headers.get("webhook-timestamp"),
    signature: req.headers.get("webhook-signature"),
  });
  if (!valid) return new Response("invalid signature", { status: 401 });

  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("bad body", { status: 400 });
  }

  const paymentId: string = body?.data?.paymentId ?? body?.paymentId ?? "";
  const type: string = String(body?.type ?? "");
  if (!paymentId) return Response.json({ ok: true, skipped: "no paymentId" });

  // paymentId 는 "{주문번호}-{임의}" 형태로 만들어 보냅니다.
  const orderNo = paymentId.split("-").slice(0, 2).join("-");
  const { data } = await db.from("orders").select("*").eq("order_no", orderNo).maybeSingle();
  if (!data) return Response.json({ ok: true, skipped: "unknown order" });
  const order = data as Order;

  if (type.startsWith("Transaction.Paid") || type === "Transaction.VirtualAccountIssued") {
    if (!type.startsWith("Transaction.Paid")) return Response.json({ ok: true });

    const v = await verifyPayment(paymentId, order.amount);
    if (!v.ok) return Response.json({ ok: false, message: v.reason }, { status: 400 });

    await fulfillOrder(order, {
      amount: v.amount,
      method: v.method,
      receiptUrl: v.receiptUrl,
      paidAt: v.paidAt,
      paymentId,
      provider: "portone",
    });
    return Response.json({ ok: true });
  }

  if (type.startsWith("Transaction.Cancelled")) {
    if (order.status === "paid") await markRefunded(order, order.amount);
    return Response.json({ ok: true });
  }

  if (type.startsWith("Transaction.Failed")) {
    if (order.status === "pending") {
      await db
        .from("orders")
        .update({
          status: "failed",
          fail_reason: body?.data?.reason ?? "결제 실패",
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id);
    }
    return Response.json({ ok: true });
  }

  return Response.json({ ok: true, skipped: type });
}
