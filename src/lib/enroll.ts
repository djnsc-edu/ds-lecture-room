import { db } from "./supabase";
import { revokeEnrollmentAssignments, syncEnrollmentAssignments } from "./access";

/**
 * 강좌 단위 수강 개설·취소.
 * 결제 기능은 2026-09 에 걷어냈고(아직 복습용 사이트), 수강은 선생님이 /admin/students 에서 직접 엽니다.
 */

/** 수강을 열어 줍니다. 이미 있으면 남은 기간에 얹어 줍니다. */
export async function grantEnrollment(opts: {
  studentId: string;
  courseId: string;
  periodDays: number;
}) {
  const { studentId, courseId, periodDays } = opts;
  const expires =
    periodDays > 0 ? new Date(Date.now() + periodDays * 86400000).toISOString() : null;

  const { data: existing } = await db
    .from("enrollments")
    .select("id, expires_at, status")
    .eq("student_id", studentId)
    .eq("course_id", courseId)
    .maybeSingle();

  if (existing) {
    const base =
      existing.expires_at && new Date(existing.expires_at).getTime() > Date.now()
        ? new Date(existing.expires_at).getTime()
        : Date.now();
    await db
      .from("enrollments")
      .update({
        status: "active",
        source: "manual",
        expires_at: periodDays > 0 ? new Date(base + periodDays * 86400000).toISOString() : null,
      })
      .eq("id", existing.id);
  } else {
    await db.from("enrollments").insert({
      student_id: studentId,
      course_id: courseId,
      source: "manual",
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
