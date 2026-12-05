import { db } from "./supabase";

/**
 * "이 학생이 이 강의를 볼 수 있는가" 를 한 군데서 판단합니다.
 *
 * 재생 페이지와 진도 저장 API가 **둘 다** 이 함수를 부릅니다.
 * 페이지를 우회한 직접 호출을 막으려면 두 곳에서 각각 확인해야 합니다.
 *
 * 볼 수 있는 경우는 세 가지입니다.
 *   1. 맛보기(is_preview) 강의        — 로그인만 했으면 누구나
 *   2. 개별 배정(assignments)         — 1:1 과외에서 선생님이 직접 배정
 *   3. 유효한 수강(enrollments)       — 선생님이 강좌 단위로 열어 줬고 기간이 남음
 */

export type Access =
  | { ok: true; via: "preview" | "assignment" | "enrollment"; expiresAt: string | null; dueDate: string | null }
  | { ok: false; reason: "none" | "expired" };

type LectureLike = { id: string; course_id: string | null; is_preview?: boolean };

export async function checkAccess(
  studentId: string,
  lecture: LectureLike
): Promise<Access> {
  // 2. 개별 배정 -----------------------------------------------------
  const { data: assigned } = await db
    .from("assignments")
    .select("id, due_date, source")
    .eq("student_id", studentId)
    .eq("lecture_id", lecture.id)
    .maybeSingle();

  // 3. 강좌 수강 -----------------------------------------------------
  let enrollment: { status: string; expires_at: string | null } | null = null;
  if (lecture.course_id) {
    const { data } = await db
      .from("enrollments")
      .select("status, expires_at")
      .eq("student_id", studentId)
      .eq("course_id", lecture.course_id)
      .maybeSingle();
    enrollment = data ?? null;
  }

  if (enrollment && enrollment.status === "active") {
    const alive = !enrollment.expires_at || new Date(enrollment.expires_at).getTime() > Date.now();
    if (alive) {
      return {
        ok: true,
        via: "enrollment",
        expiresAt: enrollment.expires_at,
        dueDate: (assigned?.due_date as string) ?? null,
      };
    }
    // 기간이 끝났으면 수강으로 생긴 배정이 남아 있어도 막습니다 — 수강 기간이 우선입니다.
    if (!assigned || assigned.source === "enrollment") {
      return { ok: false, reason: "expired" };
    }
  }

  if (assigned) {
    return { ok: true, via: "assignment", expiresAt: null, dueDate: (assigned.due_date as string) ?? null };
  }

  // 1. 맛보기 --------------------------------------------------------
  if (lecture.is_preview) {
    return { ok: true, via: "preview", expiresAt: null, dueDate: null };
  }

  return { ok: false, reason: enrollment ? "expired" : "none" };
}

/**
 * 수강이 생기면 그 강좌의 모든 강의를 이 학생에게 배정합니다.
 * 관리자 시청 현황 매트릭스가 assignments 를 기준으로 그려지기 때문에,
 * 강좌 단위로 열어 준 학생도 같은 표에 자연스럽게 나타나게 하려는 것입니다.
 */
export async function syncEnrollmentAssignments(studentId: string, courseId: string) {
  const { data: lectures } = await db
    .from("lectures")
    .select("id")
    .eq("course_id", courseId);
  if (!lectures?.length) return;

  const { data: existing } = await db
    .from("assignments")
    .select("lecture_id")
    .eq("student_id", studentId);
  const have = new Set((existing ?? []).map((a: any) => a.lecture_id));

  const rows = lectures
    .filter((l: any) => !have.has(l.id))
    .map((l: any) => ({
      student_id: studentId,
      lecture_id: l.id,
      source: "enrollment" as const,
      due_date: null,
    }));

  if (rows.length) await db.from("assignments").insert(rows);
}

/**
 * 새 강의를 강좌에 넣었을 때, 이미 수강 중인 학생 모두에게 배정합니다.
 */
export async function syncLectureToEnrollees(lectureId: string, courseId: string) {
  const { data: enrolled } = await db
    .from("enrollments")
    .select("student_id")
    .eq("course_id", courseId)
    .eq("status", "active");
  if (!enrolled?.length) return;

  const { data: existing } = await db
    .from("assignments")
    .select("student_id")
    .eq("lecture_id", lectureId);
  const have = new Set((existing ?? []).map((a: any) => a.student_id));

  const rows = enrolled
    .filter((e: any) => !have.has(e.student_id))
    .map((e: any) => ({
      student_id: e.student_id,
      lecture_id: lectureId,
      source: "enrollment" as const,
      due_date: null,
    }));

  if (rows.length) await db.from("assignments").insert(rows);
}

/** 수강을 끊을 때: 수강으로 자동 생성된 배정만 걷어냅니다(회차별 수동 배정은 남김). */
export async function revokeEnrollmentAssignments(studentId: string, courseId: string) {
  const { data: lectures } = await db.from("lectures").select("id").eq("course_id", courseId);
  const ids = (lectures ?? []).map((l: any) => l.id);
  if (!ids.length) return;

  await db
    .from("assignments")
    .delete()
    .eq("student_id", studentId)
    .eq("source", "enrollment")
    .in("lecture_id", ids);
}
