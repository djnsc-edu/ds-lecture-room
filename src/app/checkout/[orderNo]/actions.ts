"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, type Course, type Order } from "@/lib/supabase";
import { currentStudent } from "@/lib/student";
import { quote } from "@/lib/enroll";

/** 내 미결제 주문만 꺼냅니다. 남의 주문번호를 넣어도 통과하지 않습니다. */
async function myPendingOrder(orderNo: string) {
  const me = await currentStudent();
  if (!me) redirect("/login");

  const { data: order } = await db.from("orders").select("*").eq("order_no", orderNo).maybeSingle();
  if (!order || order.student_id !== me.id) redirect("/orders");
  return { me, order: order as Order };
}

/**
 * 쿠폰을 적용하거나 뗍니다.
 * 할인액은 서버가 쿠폰 표를 보고 다시 계산합니다 — 화면에서 보낸 숫자는 안 씁니다.
 */
export async function applyCoupon(formData: FormData) {
  const orderNo = String(formData.get("order_no") ?? "");
  const code = String(formData.get("coupon") ?? "").trim().toUpperCase();
  const { order } = await myPendingOrder(orderNo);
  if (order.status !== "pending") redirect(`/checkout/${orderNo}`);

  const { data: course } = await db.from("courses").select("*").eq("id", order.course_id).maybeSingle();
  if (!course) redirect("/courses");

  const q = await quote(course as Course, code || null);

  await db
    .from("orders")
    .update({
      list_price: q.listPrice,
      discount: q.discount,
      amount: q.amount,
      coupon_code: q.coupon ? q.coupon.code : null,
      fail_reason: q.couponError,
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id);

  revalidatePath(`/checkout/${orderNo}`);
  redirect(`/checkout/${orderNo}`);
}

/** 결제를 그만둡니다. */
export async function abandonOrder(formData: FormData) {
  const orderNo = String(formData.get("order_no") ?? "");
  const { order } = await myPendingOrder(orderNo);
  if (order.status === "pending") {
    await db
      .from("orders")
      .update({ status: "canceled", canceled_at: new Date().toISOString() })
      .eq("id", order.id);
  }
  redirect("/courses");
}
