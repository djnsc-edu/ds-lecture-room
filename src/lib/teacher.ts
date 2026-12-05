import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { db, pageAll, type Course, type Teacher } from "./supabase";
import { getSession } from "./session";
import { sortByCategory } from "./catalog";

/**
 * 선생님 계정과 권한 범위.
 *
 *   원장(owner)   — 전부 본다. 선생님 계정을 만들고 강좌 담당을 정한다
 *   선생님(teacher) — 자기 강좌(courses.teacher_id)와 그 회차·학생·질문·공지만 본다
 *
 * `.env` 의 ADMIN_PASSWORD 는 "마스터" 원장 세션(sid = master)으로 들어오는 비상구다.
 * 계정을 잠그거나 비밀번호를 잊었을 때 쓰고, 평소에는 각자 아이디로 들어온다.
 */

export const MASTER_SID = "master";

export type Admin = {
  id: string;
  name: string;
  role: "owner" | "teacher";
  isOwner: boolean;
  /** ADMIN_PASSWORD 로 들어온 세션 — teachers 표에 행이 없다 */
  isMaster: boolean;
};

// ── 비밀번호 ────────────────────────────────────────────────────────
// 의존성 없이 node:crypto 의 scrypt 를 씁니다. 저장 형식: scrypt$<salt hex>$<hash hex>

export function hashPassword(pw: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(pw, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(pw: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const a = scryptSync(pw, salt, 64);
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

// ── 세션 → 관리자 ────────────────────────────────────────────────────

export async function currentAdmin(): Promise<Admin | null> {
  const s = await getSession();
  if (!s || s.role !== "admin") return null;
  if (s.sid === MASTER_SID) {
    return { id: MASTER_SID, name: "관리자", role: "owner", isOwner: true, isMaster: true };
  }
  const { data } = await db.from("teachers").select("*").eq("id", s.sid).maybeSingle();
  if (!data || !data.active) return null;
  const t = data as Teacher;
  return { id: t.id, name: t.name, role: t.role, isOwner: t.role === "owner", isMaster: false };
}

export async function requireAdmin(): Promise<Admin> {
  const a = await currentAdmin();
  if (!a) redirect("/admin/login");
  return a;
}

export async function requireOwner(): Promise<Admin> {
  const a = await requireAdmin();
  if (!a.isOwner) redirect("/admin");
  return a;
}

// ── 권한 범위 ────────────────────────────────────────────────────────

export type Scope = {
  /** 원장이면 true — 아래 집합은 null */
  all: boolean;
  courseIds: Set<string> | null;
  lectureIds: Set<string> | null;
};

/** 이 관리자가 손댈 수 있는 강좌·회차. 관리자 화면과 서버 액션이 둘 다 이걸로 거릅니다. */
export async function adminScope(admin: Admin): Promise<Scope> {
  if (admin.isOwner) return { all: true, courseIds: null, lectureIds: null };

  const { data: courses } = await db.from("courses").select("id").eq("teacher_id", admin.id);
  const courseIds = new Set(((courses ?? []) as { id: string }[]).map((c) => c.id));

  const lectures = courseIds.size
    ? await pageAll<{ id: string }>(() => db.from("lectures").select("id").in("course_id", [...courseIds]))
    : [];
  const lectureIds = new Set(lectures.map((l) => l.id));

  return { all: false, courseIds, lectureIds };
}

/** 강좌가 범위 안인가. 강좌 없음(null)은 원장만 */
export function courseInScope(scope: Scope, courseId: string | null | undefined) {
  if (scope.all) return true;
  return !!courseId && scope.courseIds!.has(courseId);
}

/** 회차가 범위 안인가. 회차 없음(null)은 원장만 */
export function lectureInScope(scope: Scope, lectureId: string | null | undefined) {
  if (scope.all) return true;
  return !!lectureId && scope.lectureIds!.has(lectureId);
}

/**
 * 이 관리자에게 보이는 학생. 원장이면 null(전부).
 * 선생님은 자기 강좌를 수강 중이거나 자기 회차를 배정받은 학생 + 아직 어떤 강좌에도 수강이 없는 학생.
 * 새로 등록한 학생을 자기 강좌에 넣을 수 있어야 하므로 "수강이 아무 데도 없는 학생"은 모두에게 보입니다.
 * 배정(assignments) 표는 학생 × 회차라 커지므로 자기 회차 것만 읽습니다.
 */
export async function visibleStudentIds(scope: Scope): Promise<Set<string> | null> {
  if (scope.all) return null;

  const [students, enrollments, myAssignments] = await Promise.all([
    pageAll<{ id: string }>(() => db.from("students").select("id")),
    pageAll<{ student_id: string; course_id: string }>(() => db.from("enrollments").select("student_id, course_id")),
    scope.lectureIds!.size
      ? pageAll<{ student_id: string }>(() => db.from("assignments").select("student_id").in("lecture_id", [...scope.lectureIds!]))
      : Promise.resolve([] as { student_id: string }[]),
  ]);

  const enrolledAnywhere = new Set<string>();
  const mine = new Set<string>();
  for (const e of enrollments) {
    enrolledAnywhere.add(e.student_id);
    if (scope.courseIds!.has(e.course_id)) mine.add(e.student_id);
  }
  for (const a of myAssignments) mine.add(a.student_id);
  for (const s of students) if (!enrolledAnywhere.has(s.id)) mine.add(s.id);
  return mine;
}

/** 범위 안 강좌 전부 (강좌표 순서). 수업·출석, 과제, 성적 화면의 강좌 고르기용 */
export async function scopedCourses(scope: Scope): Promise<Course[]> {
  const all = await pageAll<Course>(() => db.from("courses").select("*"));
  return sortByCategory(all.filter((c) => courseInScope(scope, c.id)));
}

/** "김민수 · 선생님" 처럼 머리말에 보일 이름 */
export function adminLabel(admin: Admin) {
  return `${admin.name} · ${admin.isOwner ? "원장" : "선생님"}`;
}
