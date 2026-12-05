import { db, type Coupon, type Course, type Order } from "./supabase";
import { priceOf } from "./config";
import { revokeEnrollmentAssignments, syncEnrollmentAssignments } from "./access";

/**
 * 주문 금액 계산과 수강 개설을 한 군데 모아 둡니다.
 *
 * 금액은 **항상 서버에서 다시 계산합니다.** 브라우저가 보낸 금액은 참고조차 하지 않습니다.
 * 결제 완료 처리(`fulfillOrder`)는 여러 번 불려도 안전해야 합니다 —
 * 결제창 리다이렉트와 포트원 웹훅이 거의 동시에 같은 주문을 들고 오기 때문입니다.
 *
 * 선생님이 /admin 에서 무료로 열어 주는 길(`source:"manual"`)도 그대로 살아 있습니다.
 */

export type Quote = {
  listPrice: number;
  discount: number;
  amount: number;
  coupon: Coupon | null;
  couponError: string | null;
};

export async function quote(course: Course, couponCode?: string | null): Promise<Quote> {
  const listPrice = priceOf(course);
  const code = (couponCode ?? "").trim().toUpperCase();

  if (!code || listPrice === 0) {
    return { listPrice, discount: 0, amount: listPrice, coupon: null, couponError: null };
  }

  const { data: coupon } = await db
    .from("coupons")
    .select("*")
    .eq("code", code)
    .maybeSingle();

  const fail = (msg: string): Quote => ({
    listPrice,
    discount: 0,
    amount: listPrice,
    coupon: null,
    couponError: msg,
  });

  if (!coupon) return fail("없는 쿠폰 번호입니다.");
  if (!coupon.active) return fail("사용이 중지된 쿠폰입니다.");
  if (coupon.course_id && coupon.course_id !== course.id) return fail("이 강좌에는 쓸 수 없는 쿠폰입니다.");
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now() - 86400000) {
    return fail("사용 기한이 지난 쿠폰입니다.");
  }
  if (coupon.max_uses != null && coupon.used_count >= coupon.max_uses) {
    return fail("이미 다 쓰인 쿠폰입니다.");
  }

  const raw = coupon.kind === "percent"
    ? Math.floor((listPrice * coupon.value) / 100)
    : coupon.value;
  const discount = Math.max(0, Math.min(listPrice, raw));

  return { listPrice, discount, amount: listPrice - discount, coupon, couponError: null };
}

/** 수강을 열어 줍니다. 이미 있으면 남은 기간에 얹어 줍니다. source 기본값은 선생님 수동 개설. */
export async function grantEnrollment(opts: {
  studentId: string;
  courseId: string;
  periodDays: number;
  source?: "manual" | "payment";
  orderId?: string | null;
}) {
  const { studentId, courseId, periodDays, orderId } = opts;
  const source = opts.source ?? "manual";
  const expires =
    periodDays > 0 ? new Date(Date.now() + periodDays * 86400000).toISOString() : null;

  const { data: existing } = await db
    .from("enrollments")
    .select("id, expires_at, status, order_id")
    .eq("student_id", studentId)
    .eq("course_id", courseId)
    .maybeSingle();

  if (existing) {
    // 이어서 결제한 경우 남은 기간에 얹어 줍니다.
    const base =
      existing.expires_at && new Date(existing.expires_at).getTime() > Date.now()
        ? new Date(existing.expires_at).getTime()
        : Date.now();
    await db
      .from("enrollments")
      .update({
        status: "active",
        source,
        order_id: orderId ?? existing.order_id ?? null,
        expires_at: periodDays > 0 ? new Date(base + periodDays * 86400000).toISOString() : null,
      })
      .eq("id", existing.id);
  } else {
    await db.from("enrollments").insert({
      student_id: studentId,
      course_id: courseId,
      order_id: orderId ?? null,
      source,
      status: "active",
      started_at: new Date().toISOString(),
      expires_at: expires,
    });
  }

  await syncEnrollmentAssignments(studentId, courseId);
}

export async function cancelEnrollment(studentId: string, courseId: string) {
  await db
    .from("enrollments")
    .update({ status: "canceled" })
    .eq("student_id", studentId)
    .eq("course_id", courseId);
  await revokeEnrollmentAssignments(studentId, courseId);
}

/**
 * 결제가 확인된 주문을 완료 처리합니다.
 * 이미 paid 면 아무것도 하지 않고 성공을 돌려줍니다 (웹훅 중복 대비).
 */
export async function fulfillOrder(
  order: Order,
  paid: { amount: number; method: string | null; receiptUrl: string | null; paidAt: string | null; paymentId: string; provider: string }
): Promise<{ ok: true; already: boolean } | { ok: false; message: string }> {
  if (order.status === "paid") return { ok: true, already: true };
  if (order.status === "refunded" || order.status === "canceled") {
    return { ok: false, message: "이미 취소된 주문입니다." };
  }

  const { data: course } = await db
    .from("courses")
    .select("id, period_days")
    .eq("id", order.course_id)
    .maybeSingle();
  if (!course) return { ok: false, message: "강좌를 찾을 수 없습니다." };

  await db
    .from("orders")
    .update({
      status: "paid",
      payment_id: paid.paymentId,
      pg_provider: paid.provider,
      pay_method: paid.method,
      receipt_url: paid.receiptUrl,
      paid_at: paid.paidAt ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id);

  await grantEnrollment({
    studentId: order.student_id,
    courseId: order.course_id,
    periodDays: course.period_days ?? 90,
    source: "payment",
    orderId: order.id,
  });

  if (order.coupon_code) {
    const { data: c } = await db
      .from("coupons")
      .select("id, used_count")
      .eq("code", order.coupon_code)
      .maybeSingle();
    if (c) await db.from("coupons").update({ used_count: (c.used_count ?? 0) + 1 }).eq("id", c.id);
  }

  return { ok: true, already: false };
}

/** 관리자 환불 처리 — PG 취소가 끝난 뒤에 부릅니다. */
export async function markRefunded(order: Order, amount: number) {
  await db
    .from("orders")
    .update({
      status: "refunded",
      refund_amount: amount,
      canceled_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id);
  await cancelEnrollment(order.student_id, order.course_id);
}
