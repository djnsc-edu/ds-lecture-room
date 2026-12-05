"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, type Course } from "@/lib/supabase";
import { currentStudent } from "@/lib/student";
import { newOrderNo } from "@/lib/payments";
import { grantEnrollment, quote } from "@/lib/enroll";

/**
 * 수강 신청 버튼. 두 갈래로 나뉩니다.
 *   무료 강좌 → 바로 수강 개설
 *   유료 강좌 → 주문(pending)을 만들고 결제 화면으로 보냄
 *
 * 금액은 여기서 서버가 계산합니다. 폼에서 넘어온 금액은 쓰지 않습니다.
 */
export async function startEnroll(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const me = await currentStudent();
  if (!me) redirect(`/login?next=${encodeURIComponent(`/courses/${slug}`)}`);

  const { data: course } = await db
    .from("courses")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!course || !course.is_published) redirect("/courses");

  const c = course as Course;

  // 이미 수강 중이면 강의실로.
  const { data: already } = await db
    .from("enrollments")
    .select("id, status, expires_at")
    .eq("student_id", me.id)
    .eq("course_id", c.id)
    .maybeSingle();
  if (
    already?.status === "active" &&
    (!already.expires_at || new Date(already.expires_at).getTime() > Date.now())
  ) {
    redirect("/");
  }

  const q = await quote(c, null);

  if (q.amount === 0) {
    await grantEnrollment({
      studentId: me.id,
      courseId: c.id,
      periodDays: c.period_days,
      source: "manual",
    });
    revalidatePath("/");
    redirect("/?welcome=1");
  }

  // 같은 강좌로 이미 만들어 둔 미결제 주문이 있으면 재사용합니다.
  const { data: pending } = await db
    .from("orders")
    .select("order_no")
    .eq("student_id", me.id)
    .eq("course_id", c.id)
    .eq("status", "pending")
    .maybeSingle();

  if (pending?.order_no) redirect(`/checkout/${pending.order_no}`);

  const order_no = newOrderNo();
  await db.from("orders").insert({
    order_no,
    student_id: me.id,
    course_id: c.id,
    course_title: c.title,
    list_price: q.listPrice,
    discount: 0,
    amount: q.listPrice,
    status: "pending",
  });

  redirect(`/checkout/${order_no}`);
}
