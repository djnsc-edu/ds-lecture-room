"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, type Teacher, type Order } from "@/lib/supabase";
import { setSession } from "@/lib/session";
import { syncLectureToEnrollees } from "@/lib/access";
import { cancelEnrollment, grantEnrollment, markRefunded } from "@/lib/enroll";
import { cancelPayment, LIVE_PAYMENTS } from "@/lib/payments";
import { ALLOWED_TYPES, MAX_FILE_BYTES, extOf, putFile, removeFile } from "@/lib/storage";
import { autoThumbnail } from "@/lib/video";
import { ATTENDANCE_ORDER, newParentToken } from "@/lib/lms";
import type { AttendanceStatus } from "@/lib/supabase";
import {
  MASTER_SID,
  adminScope,
  courseInScope,
  hashPassword,
  lectureInScope,
  requireAdmin,
  requireOwner,
  verifyPassword,
  visibleStudentIds,
  type Admin,
} from "@/lib/teacher";

export type AdminLoginState = { error: string };

/**
 * 선생님 로그인.
 *   아이디를 적으면 teachers 표에서 찾아 비밀번호를 대조합니다.
 *   아이디를 비우면 .env 의 ADMIN_PASSWORD(원장 마스터 비밀번호)로 들어옵니다 — 계정을 잠갔을 때의 비상구.
 */
export async function adminLogin(
  _prev: AdminLoginState,
  formData: FormData
): Promise<AdminLoginState> {
  const loginId = String(formData.get("login_id") ?? "").trim();
  const pw = String(formData.get("password") ?? "");
  if (!pw) return { error: "비밀번호를 입력해 주세요." };

  if (!loginId) {
    const expected = process.env.ADMIN_PASSWORD || "";
    if (!expected) {
      return { error: "ADMIN_PASSWORD 가 설정되지 않았습니다. .env.local 을 확인해 주세요." };
    }
    if (pw !== expected) return { error: "비밀번호가 맞지 않습니다." };
    await setSession("admin", MASTER_SID);
    redirect("/admin");
  }

  const { data } = await db.from("teachers").select("*").eq("login_id", loginId).maybeSingle();
  const t = (data ?? null) as Teacher | null;
  if (!t || !t.active || !verifyPassword(pw, t.password_hash)) {
    return { error: "아이디 또는 비밀번호가 맞지 않습니다." };
  }
  await setSession("admin", t.id);
  redirect("/admin");
}

/** 학생 한 명을 이 관리자가 다뤄도 되는지 — 원장은 전부, 선생님은 자기 강좌 학생과 아직 아무 데도 안 들어간 학생 */
async function mayTouchStudent(admin: Admin, studentId: string) {
  const vis = await visibleStudentIds(await adminScope(admin));
  return !vis || vis.has(studentId);
}

function refresh(...paths: string[]) {
  for (const p of paths) revalidatePath(p);
}

// ════════════════════════════════════════════════════════════════════
//  영상 주소 알아보기
// ════════════════════════════════════════════════════════════════════

/**
 * 붙여 넣은 주소에서 영상 서비스와 ID를 알아냅니다.
 *   https://vimeo.com/123456789          → vimeo
 *   https://youtu.be/AbCdEfGhIjK         → youtube
 *   https://www.youtube.com/watch?v=...  → youtube
 * 숫자만 적으면 Vimeo, 11자리 문자열만 적으면 YouTube로 봅니다.
 */
function parseVideo(raw: string): { source: "vimeo" | "youtube"; id: string } | null {
  const v = raw.trim();
  if (!v) return null;

  if (/youtu\.?be/i.test(v)) {
    const m =
      v.match(/[?&]v=([A-Za-z0-9_-]{11})/) ||
      v.match(/youtu\.be\/([A-Za-z0-9_-]{11})/) ||
      v.match(/\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/);
    return m ? { source: "youtube", id: m[1] } : null;
  }

  if (/vimeo\.com/i.test(v)) {
    const m = v.match(/vimeo\.com\/(?:video\/)?(\d{6,})/);
    return m ? { source: "vimeo", id: m[1] } : null;
  }

  if (/^\d{6,}$/.test(v)) return { source: "vimeo", id: v };
  if (/^[A-Za-z0-9_-]{11}$/.test(v)) return { source: "youtube", id: v };
  return null;
}

function code6() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function slugify(s: string) {
  const base = s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣\s-]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 40);
  return base || `course-${Date.now().toString(36)}`;
}

const num = (v: FormDataEntryValue | null, fallback = 0) => {
  const n = Number(String(v ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : fallback;
};

// ════════════════════════════════════════════════════════════════════
//  학생
// ════════════════════════════════════════════════════════════════════

export async function addStudent(formData: FormData) {
  await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").replace(/[^0-9]/g, "");
  const typed = String(formData.get("phone_last4") ?? "").trim();
  const phone_last4 = phone ? phone.slice(-4) : typed;
  const note = String(formData.get("note") ?? "").trim() || null;
  const parent_phone = String(formData.get("parent_phone") ?? "").replace(/[^0-9]/g, "") || null;
  if (!name || !phone_last4) return;

  await db.from("students").insert({
    name,
    phone: phone || null,
    parent_phone,
    phone_last4,
    note,
    access_code: code6(),
  });
  refresh("/admin/students", "/admin");
}

export async function toggleStudent(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id || !(await mayTouchStudent(admin, id))) return;
  await db.from("students").update({ active: !active }).eq("id", id);
  refresh("/admin/students");
}

/** 학생 유형(현강생 live / 온라인 전용 online) 변경. 덜 본 학생·알림 대상이 달라집니다. */
export async function setStudentType(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const type = String(formData.get("type") ?? "") === "online" ? "online" : "live";
  if (!id || !(await mayTouchStudent(admin, id))) return;
  await db.from("students").update({ student_type: type }).eq("id", id);
  refresh("/admin/students", "/admin");
}

export async function resetCode(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id || !(await mayTouchStudent(admin, id))) return;
  await db.from("students").update({ access_code: code6() }).eq("id", id);
  refresh("/admin/students");
}

/** 학생에게 강좌 수강을 열어 줍니다. 그 강좌의 전 회차가 배정됩니다. */
export async function grantCourse(formData: FormData) {
  const admin = await requireAdmin();
  const student_id = String(formData.get("student_id") ?? "");
  const course_id = String(formData.get("course_id") ?? "");
  if (!student_id || !course_id) return;
  if (!courseInScope(await adminScope(admin), course_id)) return;

  const { data: course } = await db
    .from("courses")
    .select("period_days")
    .eq("id", course_id)
    .maybeSingle();

  await grantEnrollment({
    studentId: student_id,
    courseId: course_id,
    periodDays: Number(formData.get("period_days")) || course?.period_days || 90,
  });
  refresh("/admin/students", "/admin");
}

export async function revokeCourse(formData: FormData) {
  const admin = await requireAdmin();
  const student_id = String(formData.get("student_id") ?? "");
  const course_id = String(formData.get("course_id") ?? "");
  if (!student_id || !course_id) return;
  if (!courseInScope(await adminScope(admin), course_id)) return;
  await cancelEnrollment(student_id, course_id);
  refresh("/admin/students", "/admin");
}

// ════════════════════════════════════════════════════════════════════
//  강좌
// ════════════════════════════════════════════════════════════════════

/** 강좌 폼의 공통 칼럼. 강좌표(코드·유형·범위·시간·정원·수강료 안내)까지 포함 */
function courseFields(formData: FormData) {
  const text = (k: string, max = 200) => String(formData.get(k) ?? "").trim().slice(0, max) || null;
  const intOrNull = (k: string) => { const v = String(formData.get(k) ?? "").trim(); return v ? Math.max(0, Math.round(num(v))) : null; };
  const numOrNull = (k: string) => { const v = String(formData.get(k) ?? "").trim(); return v ? Math.max(0, num(v)) : null; };
  return {
    subject: text("subject"),
    grade: text("grade"),
    summary: text("summary"),
    description: text("description", 4000),
    period_days: Math.max(1, Math.round(num(formData.get("period_days"), 90))),
    is_published: formData.get("is_published") === "on",
    is_archived: formData.get("is_archived") === "on",
    code: text("code", 20),
    track: text("track", 20),
    category: text("category", 40),
    curriculum: text("curriculum", 500),
    prerequisite: text("prerequisite", 200),
    hours_per_session: numOrNull("hours_per_session"),
    sessions_per_week: intOrNull("sessions_per_week"),
    total_hours: numOrNull("total_hours"),
    capacity: intOrNull("capacity"),
    tuition: intOrNull("tuition"),
    tuition_discount: intOrNull("tuition_discount"),
    // 온라인 수강신청·결제 금액 (실제 결제 기준). is_free 면 무료로 바로 수강.
    price: Math.max(0, Math.round(num(formData.get("price"), 0))),
    sale_price: intOrNull("sale_price"),
    is_free: formData.get("is_free") === "on",
    // 공개 온라인 플랫폼 — 공개 메인 노출 여부와 포인트 색
    is_public: formData.get("is_public") === "on",
    accent_color: /^#[0-9a-fA-F]{6}$/.test(String(formData.get("accent_color") ?? "")) ? String(formData.get("accent_color")) : null,
    sort_order: intOrNull("sort_order") ?? 0,
    // 현장 강의 시간표 — 요일 체크박스는 여러 값으로 옵니다
    days: formData.getAll("days").map(String).filter((d) => DAYS.includes(d)).join(",") || null,
    time_text: text("time_text", 40),
    start_date: /^\d{4}-\d{2}-\d{2}$/.test(String(formData.get("start_date") ?? "")) ? String(formData.get("start_date")) : null,
    room: text("room", 40),
  };
}
const DAYS = ["월", "화", "수", "목", "금", "토", "일"];

export async function addCourse(formData: FormData) {
  const admin = await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return;

  // 선생님이 만든 강좌는 자동으로 자기 담당. 원장은 폼에서 고릅니다(마스터 세션은 담당 없음도 가능).
  const teacher_id = admin.isOwner
    ? String(formData.get("teacher_id") ?? "") || (admin.isMaster ? null : admin.id)
    : admin.id;

  const typedSlug = String(formData.get("slug") ?? "").trim();
  let slug = typedSlug ? slugify(typedSlug) : slugify(title);

  const { data: clash } = await db.from("courses").select("id").eq("slug", slug).maybeSingle();
  if (clash) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

  await db.from("courses").insert({
    slug,
    title,
    ...courseFields(formData),
    teacher_id,
  });
  refresh("/admin/courses", "/courses", "/admin");
}

export async function updateCourse(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("course_id") ?? "");
  if (!id) return;
  if (!courseInScope(await adminScope(admin), id)) return;

  const patch: Record<string, unknown> = {
    title: String(formData.get("title") ?? "").trim() || undefined,
    ...courseFields(formData),
  };
  // 담당 선생님은 원장만 바꿉니다.
  if (admin.isOwner && formData.has("teacher_id")) {
    patch.teacher_id = String(formData.get("teacher_id") ?? "") || null;
  }

  await db.from("courses").update(patch).eq("id", id);
  refresh("/admin/courses", "/courses", "/admin");
}

// ════════════════════════════════════════════════════════════════════
//  강의
// ════════════════════════════════════════════════════════════════════

const THUMB_EXT = ["png", "jpg", "jpeg", "webp", "gif"];
/** 직접 올린 썸네일 이미지를 저장하고 회차에 연결합니다. 올린 게 없으면 false(자동 썸네일 유지). */
async function saveThumbnailUpload(lectureId: string, file: FormDataEntryValue | null): Promise<boolean> {
  if (!file || typeof file === "string" || file.size === 0) return false;
  const ext = extOf(file.name);
  if (!THUMB_EXT.includes(ext) || file.size > MAX_FILE_BYTES) return false;
  const { data: cur } = await db.from("lectures").select("thumbnail_path").eq("id", lectureId).maybeSingle();
  if (cur?.thumbnail_path) { try { await removeFile(cur.thumbnail_path); } catch {} }
  const token = Math.random().toString(36).slice(2, 8);
  const path = `thumbnails/${lectureId}/${token}.${ext}`;
  await putFile(path, new Uint8Array(await file.arrayBuffer()), ALLOWED_TYPES[ext] ?? "image/jpeg");
  await db.from("lectures").update({ thumbnail_path: path, thumbnail_url: `/api/thumb/${lectureId}` }).eq("id", lectureId);
  return true;
}

export async function addLecture(formData: FormData) {
  const admin = await requireAdmin();
  const lesson_no = Number(formData.get("lesson_no")) || 1;
  const title = String(formData.get("title") ?? "").trim();
  const lesson_date = String(formData.get("lesson_date") ?? "");
  const video = parseVideo(String(formData.get("vimeo_id") ?? ""));
  let duration_sec = Math.round((Number(formData.get("duration_min")) || 50) * 60);
  const due_date = String(formData.get("due_date") ?? "") || null;
  const course_id = String(formData.get("course_id") ?? "") || null;
  const studentIds = formData.getAll("students").map(String).filter(Boolean);

  if (!title || !lesson_date || !video) return;
  // 선생님은 자기 강좌에만 회차를 넣을 수 있습니다. 강좌 없는 회차는 원장만.
  if (!courseInScope(await adminScope(admin), course_id)) return;

  // 썸네일·길이 자동 수집. Vimeo 는 oEmbed 길이를 우선합니다(YouTube 길이는 직접 입력).
  const auto = await autoThumbnail(video.source, video.id);
  if (video.source === "vimeo" && auto.durationSec) duration_sec = auto.durationSec;

  const { data: lecture } = await db
    .from("lectures")
    .insert({
      lesson_no,
      title,
      lesson_date,
      source: video.source,
      vimeo_id: video.id,
      duration_sec,
      course_id,
      is_preview: formData.get("is_preview") === "on",
      summary: String(formData.get("summary") ?? "").trim() || null,
      unit: String(formData.get("unit") ?? "").trim().slice(0, 40) || null,
      thumbnail_url: auto.thumbnail,
    })
    .select("id")
    .single();

  // 직접 올린 썸네일이 있으면 자동 썸네일을 덮어씁니다.
  if (lecture) await saveThumbnailUpload(lecture.id, formData.get("thumbnail_file"));

  if (lecture && studentIds.length) {
    await db.from("assignments").insert(
      studentIds.map((student_id) => ({
        student_id,
        lecture_id: lecture.id,
        due_date,
        source: "manual",
      }))
    );
  }

  // 이 강좌를 이미 수강 중인 학생에게도 새 회차를 열어 줍니다.
  if (lecture && course_id) await syncLectureToEnrollees(lecture.id, course_id);

  refresh("/admin/lectures", "/admin", "/");
}

/**
 * 회차 정보를 고칩니다.
 * YouTube로 운영하다 Vimeo로 옮길 때 링크만 바꿔 끼우는 용도입니다.
 * 시청 기록은 회차에 붙어 있어서 링크를 바꿔도 그대로 남습니다.
 */
export async function updateLecture(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("lecture_id") ?? "");
  if (!id) return;
  const scope = await adminScope(admin);
  if (!lectureInScope(scope, id)) return;

  const patch: Record<string, unknown> = {};

  const title = String(formData.get("title") ?? "").trim();
  if (title) patch.title = title;

  const lesson_no = Number(formData.get("lesson_no"));
  if (lesson_no > 0) patch.lesson_no = lesson_no;

  const lesson_date = String(formData.get("lesson_date") ?? "");
  if (lesson_date) patch.lesson_date = lesson_date;

  const duration_min = Number(formData.get("duration_min"));
  if (duration_min > 0) patch.duration_sec = Math.round(duration_min * 60);

  patch.summary = String(formData.get("summary") ?? "").trim() || null;
  patch.unit = String(formData.get("unit") ?? "").trim().slice(0, 40) || null;
  patch.is_preview = formData.get("is_preview") === "on";

  const course_id = String(formData.get("course_id") ?? "");
  if (course_id !== "") {
    const next = course_id === "none" ? null : course_id;
    if (!courseInScope(scope, next)) return; // 자기 강좌 밖으로 옮길 수 없습니다
    patch.course_id = next;
  }

  const raw = String(formData.get("vimeo_id") ?? "").trim();
  if (raw) {
    const video = parseVideo(raw);
    if (!video) return; // 알아볼 수 없는 링크면 아무것도 바꾸지 않습니다
    patch.source = video.source;
    patch.vimeo_id = video.id;
    // 링크를 바꾸면 자동 썸네일을 새로 가져옵니다(직접 올린 썸네일이 있으면 아래서 덮어씀).
    const auto = await autoThumbnail(video.source, video.id);
    patch.thumbnail_url = auto.thumbnail;
    if (video.source === "vimeo" && auto.durationSec && !(duration_min > 0)) patch.duration_sec = auto.durationSec;
  }

  await db.from("lectures").update(patch).eq("id", id);
  // 직접 올린 썸네일이 있으면 덮어씁니다.
  await saveThumbnailUpload(id, formData.get("thumbnail_file"));

  if (typeof patch.course_id === "string") {
    await syncLectureToEnrollees(id, patch.course_id);
  }

  refresh("/admin/lectures", "/admin", "/");
}

export async function updateAssignments(formData: FormData) {
  const admin = await requireAdmin();
  const lecture_id = String(formData.get("lecture_id") ?? "");
  const due_date = String(formData.get("due_date") ?? "") || null;
  const wanted = new Set(formData.getAll("students").map(String).filter(Boolean));
  if (!lecture_id) return;
  if (!lectureInScope(await adminScope(admin), lecture_id)) return;

  const { data: current } = await db
    .from("assignments")
    .select("id, student_id")
    .eq("lecture_id", lecture_id);

  const have = new Set((current ?? []).map((a: any) => a.student_id));

  const toAdd = [...wanted].filter((id) => !have.has(id));
  const toRemove = (current ?? [])
    .filter((a: any) => !wanted.has(a.student_id))
    .map((a: any) => a.id);

  if (toAdd.length) {
    await db
      .from("assignments")
      .insert(toAdd.map((student_id) => ({ student_id, lecture_id, due_date, source: "manual" })));
  }
  if (toRemove.length) {
    await db.from("assignments").delete().in("id", toRemove);
  }
  refresh("/admin/lectures", "/admin", "/");
}

// ════════════════════════════════════════════════════════════════════
//  수업 자료
// ════════════════════════════════════════════════════════════════════

/**
 * 자료 추가. 파일을 올렸으면 Storage 에 넣고, 아니면 외부 링크로 저장합니다.
 * 제목을 비우면 파일 이름을 제목으로 씁니다.
 */
export async function addMaterial(formData: FormData) {
  const admin = await requireAdmin();
  const lecture_id = String(formData.get("lecture_id") ?? "") || null;
  const course_id = String(formData.get("course_id") ?? "") || null;
  if (!lecture_id && !course_id) return;
  const scope = await adminScope(admin);
  if (lecture_id ? !lectureInScope(scope, lecture_id) : !courseInScope(scope, course_id)) return;

  const file = formData.get("file");
  const url = String(formData.get("url") ?? "").trim();
  let title = String(formData.get("title") ?? "").trim();
  // 자료실 구역은 강좌 공통 자료에만. 회차 자료는 회차별로 묶여 보이므로 구역이 없습니다.
  const section = course_id ? String(formData.get("section") ?? "").trim().slice(0, 40) || null : null;

  if (file instanceof File && file.size > 0) {
    const ext = extOf(file.name);
    if (!ALLOWED_TYPES[ext]) return; // 허용 목록 밖의 파일은 조용히 거절 — 화면 안내문에 목록이 있습니다
    if (file.size > MAX_FILE_BYTES) return;
    if (!title) title = file.name.replace(/\.[a-z0-9]+$/i, "");

    const scope = lecture_id ? `lectures/${lecture_id}` : `courses/${course_id}`;
    const path = `${scope}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    await putFile(path, new Uint8Array(await file.arrayBuffer()), ALLOWED_TYPES[ext]);

    await db.from("materials").insert({
      title,
      url: "",
      lecture_id,
      course_id,
      kind: ext === "pdf" ? "pdf" : "file",
      storage_path: path,
      size_bytes: file.size,
      section,
    });
  } else {
    if (!title || !url) return;
    if (!/^https?:\/\//i.test(url)) return;
    await db.from("materials").insert({
      title,
      url,
      lecture_id,
      course_id,
      kind: /\.pdf($|\?)/i.test(url) ? "pdf" : "link",
      storage_path: null,
      size_bytes: null,
      section,
    });
  }
  refresh("/admin/lectures", "/admin/courses");
}

export async function deleteMaterial(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const { data } = await db
    .from("materials")
    .select("storage_path, lecture_id, course_id")
    .eq("id", id)
    .maybeSingle();
  if (!data) return;
  const scope = await adminScope(admin);
  if (data.lecture_id ? !lectureInScope(scope, data.lecture_id) : !courseInScope(scope, data.course_id)) return;
  await db.from("materials").delete().eq("id", id);
  if (data?.storage_path) await removeFile(data.storage_path); // DB 먼저, 파일은 뒤에 — 파일 삭제가 실패해도 목록에서는 사라집니다
  refresh("/admin/lectures", "/admin/courses");
}

// ════════════════════════════════════════════════════════════════════
//  퀴즈
// ════════════════════════════════════════════════════════════════════

/**
 * 문제를 텍스트 한 덩어리로 받습니다. 빈 줄로 문제를 나눕니다.
 *
 *   지수법칙에서 a^0 의 값은?
 *   - 0
 *   - *1
 *   - a
 *   > 0이 아닌 모든 수의 0제곱은 1입니다.
 *
 * `-` 로 시작하면 보기, 보기 앞에 `*` 가 붙으면 정답, `>` 로 시작하면 해설입니다.
 */
function parseQuizText(text: string) {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      const body: string[] = [];
      const choices: string[] = [];
      let answer = 0;
      let explanation: string | null = null;

      for (const line of lines) {
        if (line.startsWith("-")) {
          let c = line.slice(1).trim();
          if (c.startsWith("*")) {
            answer = choices.length;
            c = c.slice(1).trim();
          }
          choices.push(c);
        } else if (line.startsWith(">")) {
          explanation = line.slice(1).trim();
        } else {
          body.push(line);
        }
      }

      if (!body.length || choices.length < 2) return null;
      return { body: body.join(" "), choices, answer, explanation };
    })
    .filter(Boolean) as { body: string; choices: string[]; answer: number; explanation: string | null }[];
}

export async function saveQuiz(formData: FormData) {
  const admin = await requireAdmin();
  const lecture_id = String(formData.get("lecture_id") ?? "");
  const text = String(formData.get("text") ?? "");
  if (!lecture_id) return;
  if (!lectureInScope(await adminScope(admin), lecture_id)) return;

  const parsed = parseQuizText(text);

  const { data: existing } = await db
    .from("quizzes")
    .select("id")
    .eq("lecture_id", lecture_id)
    .maybeSingle();

  // 문제를 다 지우면 퀴즈 자체를 없앱니다.
  if (!parsed.length) {
    if (existing) {
      await db.from("quiz_questions").delete().eq("quiz_id", existing.id);
      await db.from("quizzes").delete().eq("id", existing.id);
    }
    refresh("/admin/lectures");
    return;
  }

  let quizId = existing?.id as string | undefined;
  const pass_score = Math.max(0, Math.min(100, Math.round(num(formData.get("pass_score"), 60))));
  const title = String(formData.get("quiz_title") ?? "").trim() || "확인 문제";

  if (quizId) {
    await db.from("quizzes").update({ pass_score, title }).eq("id", quizId);
    await db.from("quiz_questions").delete().eq("quiz_id", quizId);
  } else {
    const { data: made } = await db
      .from("quizzes")
      .insert({ lecture_id, pass_score, title })
      .select("id")
      .single();
    quizId = made?.id;
  }
  if (!quizId) return;

  await db.from("quiz_questions").insert(
    parsed.map((q, i) => ({
      quiz_id: quizId,
      seq: i + 1,
      body: q.body,
      choices: q.choices,
      answer: q.answer,
      explanation: q.explanation,
    }))
  );

  refresh("/admin/lectures");
}

// ════════════════════════════════════════════════════════════════════
//  공지 · 질문
// ════════════════════════════════════════════════════════════════════

export async function addNotice(formData: FormData) {
  const admin = await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!title || !body) return;
  const course_id = String(formData.get("course_id") ?? "") || null;
  // 전체 공지(강좌 없음)는 원장만. 선생님은 자기 강좌 공지만.
  if (!courseInScope(await adminScope(admin), course_id)) return;
  await db.from("notices").insert({
    title,
    body,
    pinned: formData.get("pinned") === "on",
    course_id,
  });
  refresh("/admin/notices", "/notices", "/");
}

export async function deleteNotice(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const { data } = await db.from("notices").select("course_id").eq("id", id).maybeSingle();
  if (!data || !courseInScope(await adminScope(admin), data.course_id)) return;
  await db.from("notices").delete().eq("id", id);
  refresh("/admin/notices", "/notices", "/");
}

export async function answerQuestion(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const answer = String(formData.get("answer") ?? "").trim();
  if (!id || !answer) return;
  const { data } = await db.from("questions").select("lecture_id").eq("id", id).maybeSingle();
  if (!data) return;
  // 회차 질문은 그 회차 담당만, 회차 없는 일반 질문은 원장만 답합니다.
  if (!lectureInScope(await adminScope(admin), data.lecture_id)) return;
  await db
    .from("questions")
    .update({
      answer,
      answered_at: new Date().toISOString(),
      answered_by: admin.isMaster ? null : admin.id,
    })
    .eq("id", id);
  refresh("/admin/qna", "/qna");
}

// ════════════════════════════════════════════════════════════════════
//  선생님 계정 — 원장만
// ════════════════════════════════════════════════════════════════════

export async function addTeacher(formData: FormData) {
  await requireOwner();
  const name = String(formData.get("name") ?? "").trim();
  const login_id = String(formData.get("login_id") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "teacher") === "owner" ? "owner" : "teacher";
  if (!name || !/^[a-z0-9_.-]{2,30}$/.test(login_id) || password.length < 4) return;

  const { data: clash } = await db.from("teachers").select("id").eq("login_id", login_id).maybeSingle();
  if (clash) return;

  await db.from("teachers").insert({
    name,
    login_id,
    password_hash: hashPassword(password),
    role,
    active: true,
  });
  refresh("/admin/teachers");
}

export async function toggleTeacher(formData: FormData) {
  const me = await requireOwner();
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id || id === me.id) return; // 자기 자신은 못 끕니다
  await db.from("teachers").update({ active: !active }).eq("id", id);
  refresh("/admin/teachers");
}

export async function resetTeacherPassword(formData: FormData) {
  await requireOwner();
  const id = String(formData.get("id") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!id || password.length < 4) return;
  await db.from("teachers").update({ password_hash: hashPassword(password) }).eq("id", id);
  refresh("/admin/teachers");
}

// ════════════════════════════════════════════════════════════════════
//  수업 일정 · 출석
// ════════════════════════════════════════════════════════════════════

export async function addSession(formData: FormData) {
  const admin = await requireAdmin();
  const course_id = String(formData.get("course_id") ?? "");
  const session_date = String(formData.get("session_date") ?? "");
  if (!course_id || !/^\d{4}-\d{2}-\d{2}$/.test(session_date)) return;
  if (!courseInScope(await adminScope(admin), course_id)) return;

  const { data: last } = await db
    .from("sessions")
    .select("session_no")
    .eq("course_id", course_id)
    .order("session_no", { ascending: false })
    .limit(1);
  const nextNo = ((last ?? [])[0]?.session_no ?? 0) + 1;

  await db.from("sessions").insert({
    course_id,
    session_no: Number(formData.get("session_no")) || nextNo,
    session_date,
    start_time: String(formData.get("start_time") ?? "").trim() || null,
    end_time: String(formData.get("end_time") ?? "").trim() || null,
    room: String(formData.get("room") ?? "").trim() || null,
    zoom_url: /^https?:\/\//i.test(String(formData.get("zoom_url") ?? "")) ? String(formData.get("zoom_url")).trim() : null,
    topic: String(formData.get("topic") ?? "").trim() || null,
  });
  refresh("/admin/sessions", "/");
}

/** 강좌의 요일·시간을 따라 앞으로 N주치 수업을 한 번에 만듭니다. 이미 같은 날짜가 있으면 건너뜁니다. */
export async function generateSessions(formData: FormData) {
  const admin = await requireAdmin();
  const course_id = String(formData.get("course_id") ?? "");
  const weeks = Math.min(26, Math.max(1, Number(formData.get("weeks")) || 4));
  if (!course_id || !courseInScope(await adminScope(admin), course_id)) return;

  const { data: c } = await db.from("courses").select("days, time_text, start_date, room").eq("id", course_id).maybeSingle();
  if (!c?.days) return;
  const DAY_IDX: Record<string, number> = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
  const wanted = String(c.days).split(",").map((d: string) => DAY_IDX[d.trim()]).filter((n: number) => n != null);
  if (!wanted.length) return;
  const [start_time, end_time] = String(c.time_text ?? "").split("~").map((t: string) => t.trim() || null);

  const { data: existing } = await db.from("sessions").select("session_no, session_date").eq("course_id", course_id);
  const have = new Set(((existing ?? []) as { session_date: string }[]).map((s) => s.session_date));
  let no = Math.max(0, ...((existing ?? []) as { session_no: number }[]).map((s) => s.session_no));

  const from = c.start_date && c.start_date > new Date().toISOString().slice(0, 10) ? new Date(c.start_date) : new Date();
  from.setHours(12, 0, 0, 0);
  const rows: Record<string, unknown>[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(from.getTime() + i * 86400000);
    if (!wanted.includes(d.getDay())) continue;
    const iso = d.toISOString().slice(0, 10);
    if (have.has(iso)) continue;
    rows.push({ course_id, session_no: ++no, session_date: iso, start_time, end_time, room: c.room ?? null, zoom_url: null, topic: null });
  }
  if (rows.length) await db.from("sessions").insert(rows);
  refresh("/admin/sessions", "/");
}

export async function updateSession(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const { data: sess } = await db.from("sessions").select("course_id").eq("id", id).maybeSingle();
  if (!sess || !courseInScope(await adminScope(admin), sess.course_id)) return;
  const session_date = String(formData.get("session_date") ?? "");
  await db
    .from("sessions")
    .update({
      session_no: Number(formData.get("session_no")) || undefined,
      session_date: /^\d{4}-\d{2}-\d{2}$/.test(session_date) ? session_date : undefined,
      start_time: String(formData.get("start_time") ?? "").trim() || null,
      end_time: String(formData.get("end_time") ?? "").trim() || null,
      room: String(formData.get("room") ?? "").trim() || null,
      zoom_url: /^https?:\/\//i.test(String(formData.get("zoom_url") ?? "")) ? String(formData.get("zoom_url")).trim() : null,
      topic: String(formData.get("topic") ?? "").trim() || null,
    })
    .eq("id", id);
  refresh("/admin/sessions", "/");
}

export async function deleteSession(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const { data: sess } = await db.from("sessions").select("course_id").eq("id", id).maybeSingle();
  if (!sess || !courseInScope(await adminScope(admin), sess.course_id)) return;
  await db.from("attendance").delete().eq("session_id", id);
  await db.from("sessions").delete().eq("id", id);
  refresh("/admin/sessions", "/");
}

/** 출석 체크 — 학생마다 status_<student_id> 값으로 옵니다. 비우면(--) 기록을 지웁니다. */
export async function saveAttendance(formData: FormData) {
  const admin = await requireAdmin();
  const session_id = String(formData.get("session_id") ?? "");
  if (!session_id) return;
  const { data: sess } = await db.from("sessions").select("course_id").eq("id", session_id).maybeSingle();
  if (!sess || !courseInScope(await adminScope(admin), sess.course_id)) return;

  const rows: { session_id: string; student_id: string; status: AttendanceStatus; note: string | null; marked_at: string }[] = [];
  const clear: string[] = [];
  const now = new Date().toISOString();
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("status_")) continue;
    const student_id = key.slice(7);
    const status = String(value);
    const note = String(formData.get(`note_${student_id}`) ?? "").trim().slice(0, 100) || null;
    if (!status) clear.push(student_id);
    else if ((ATTENDANCE_ORDER as string[]).includes(status)) {
      rows.push({ session_id, student_id, status: status as AttendanceStatus, note, marked_at: now });
    }
  }
  if (rows.length) await db.from("attendance").upsert(rows, { onConflict: "session_id,student_id" });
  if (clear.length) await db.from("attendance").delete().eq("session_id", session_id).in("student_id", clear);
  refresh("/admin/sessions", "/grades");
}

// ════════════════════════════════════════════════════════════════════
//  과제 · 채점
// ════════════════════════════════════════════════════════════════════

export async function addTask(formData: FormData) {
  const admin = await requireAdmin();
  const course_id = String(formData.get("course_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!course_id || !title) return;
  if (!courseInScope(await adminScope(admin), course_id)) return;
  const due = String(formData.get("due_at") ?? "").trim();
  await db.from("tasks").insert({
    course_id,
    lecture_id: String(formData.get("lecture_id") ?? "") || null,
    title,
    body: String(formData.get("body") ?? "").trim() || null,
    due_at: due ? new Date(due).toISOString() : null,
    max_score: Math.max(1, Math.round(num(formData.get("max_score"), 100))),
    allow_file: formData.get("allow_file") !== "off",
    created_by: admin.isMaster ? null : admin.id,
  });
  refresh("/admin/tasks", "/assignments");
}

export async function deleteTask(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const { data: t } = await db.from("tasks").select("course_id").eq("id", id).maybeSingle();
  if (!t || !courseInScope(await adminScope(admin), t.course_id)) return;
  const { data: subs } = await db.from("task_submissions").select("storage_path").eq("task_id", id);
  await db.from("task_submissions").delete().eq("task_id", id);
  await db.from("tasks").delete().eq("id", id);
  for (const sub of (subs ?? []) as { storage_path: string | null }[]) {
    if (sub.storage_path) await removeFile(sub.storage_path);
  }
  refresh("/admin/tasks", "/assignments");
}

export async function gradeSubmission(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const scoreRaw = String(formData.get("score") ?? "").trim();
  if (!id) return;
  const { data: sub } = await db.from("task_submissions").select("task_id").eq("id", id).maybeSingle();
  if (!sub) return;
  const { data: t } = await db.from("tasks").select("course_id, max_score").eq("id", sub.task_id).maybeSingle();
  if (!t || !courseInScope(await adminScope(admin), t.course_id)) return;

  if (scoreRaw === "") {
    // 점수를 비우면 채점 취소 → 학생이 다시 제출할 수 있습니다
    await db.from("task_submissions").update({ score: null, feedback: null, graded_at: null, graded_by: null }).eq("id", id);
  } else {
    const score = Math.max(0, Math.min(t.max_score, Math.round(num(scoreRaw))));
    await db
      .from("task_submissions")
      .update({
        score,
        feedback: String(formData.get("feedback") ?? "").trim().slice(0, 2000) || null,
        graded_at: new Date().toISOString(),
        graded_by: admin.isMaster ? null : admin.id,
      })
      .eq("id", id);
  }
  refresh("/admin/tasks", "/assignments", "/grades");
}

// ════════════════════════════════════════════════════════════════════
//  시험 · 성적
// ════════════════════════════════════════════════════════════════════

export async function addExam(formData: FormData) {
  const admin = await requireAdmin();
  const course_id = String(formData.get("course_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!course_id || !title) return;
  if (!courseInScope(await adminScope(admin), course_id)) return;
  const exam_date = String(formData.get("exam_date") ?? "");
  await db.from("exams").insert({
    course_id,
    title,
    exam_date: /^\d{4}-\d{2}-\d{2}$/.test(exam_date) ? exam_date : null,
    max_score: Math.max(1, Math.round(num(formData.get("max_score"), 100))),
  });
  refresh("/admin/exams", "/grades");
}

export async function deleteExam(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const { data: e } = await db.from("exams").select("course_id").eq("id", id).maybeSingle();
  if (!e || !courseInScope(await adminScope(admin), e.course_id)) return;
  await db.from("exam_scores").delete().eq("exam_id", id);
  await db.from("exams").delete().eq("id", id);
  refresh("/admin/exams", "/grades");
}

/** 점수 입력 — 학생마다 score_<student_id>. 비우면 기록을 지웁니다. */
export async function saveScores(formData: FormData) {
  const admin = await requireAdmin();
  const exam_id = String(formData.get("exam_id") ?? "");
  if (!exam_id) return;
  const { data: e } = await db.from("exams").select("course_id, max_score").eq("id", exam_id).maybeSingle();
  if (!e || !courseInScope(await adminScope(admin), e.course_id)) return;

  const rows: { exam_id: string; student_id: string; score: number; note: string | null; updated_at: string }[] = [];
  const clear: string[] = [];
  const now = new Date().toISOString();
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("score_")) continue;
    const student_id = key.slice(6);
    const raw = String(value).trim();
    const note = String(formData.get(`note_${student_id}`) ?? "").trim().slice(0, 100) || null;
    if (raw === "") { clear.push(student_id); continue; }
    const n = Number(raw.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(n)) continue;
    rows.push({ exam_id, student_id, score: Math.max(0, Math.min(e.max_score, n)), note, updated_at: now });
  }
  if (rows.length) await db.from("exam_scores").upsert(rows, { onConflict: "exam_id,student_id" });
  if (clear.length) await db.from("exam_scores").delete().eq("exam_id", exam_id).in("student_id", clear);
  refresh("/admin/exams", "/grades");
}

// ════════════════════════════════════════════════════════════════════
//  학생 일괄 등록 · 학부모 열람 링크
// ════════════════════════════════════════════════════════════════════

/**
 * 엑셀에서 복사해 붙여 넣은 표를 받습니다. 한 줄에 한 명, 탭이나 쉼표로 구분:
 *   이름  연락처  학부모연락처  메모
 * 연락처가 같은 학생이 이미 있으면 건너뜁니다.
 */
export async function importStudents(formData: FormData) {
  await requireAdmin();
  const text = String(formData.get("text") ?? "");
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return;

  const { data: existing } = await db.from("students").select("phone, name");
  const havePhone = new Set(((existing ?? []) as { phone: string | null }[]).map((s) => s.phone).filter(Boolean));

  const rows = [];
  for (const line of lines) {
    const cols = line.split(/\t|,|\s{2,}/).map((c) => c.trim());
    const [name, phoneRaw = "", parentRaw = "", ...rest] = cols;
    if (!name || /^이름$/.test(name)) continue; // 머리글 줄 건너뜀
    const phone = phoneRaw.replace(/[^0-9]/g, "");
    if (phone && havePhone.has(phone)) continue;
    if (phone) havePhone.add(phone);
    rows.push({
      name: name.slice(0, 30),
      phone: phone || null,
      parent_phone: parentRaw.replace(/[^0-9]/g, "") || null,
      phone_last4: phone ? phone.slice(-4) : code6().slice(0, 4),
      note: rest.join(" ").trim().slice(0, 60) || null,
      access_code: code6(),
    });
  }
  if (rows.length) await db.from("students").insert(rows);
  refresh("/admin/students", "/admin");
}

/** 학부모 열람 링크를 (재)발급합니다. 예전 링크는 바로 죽습니다. */
export async function resetParentToken(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id || !(await mayTouchStudent(admin, id))) return;
  await db.from("students").update({ parent_token: newParentToken() }).eq("id", id);
  refresh("/admin/students");
}

// ════════════════════════════════════════════════════════════════════
//  결제 · 쿠폰 (매출은 학원 전체 정보라 원장만)
// ════════════════════════════════════════════════════════════════════

/** 계좌이체처럼 PG를 거치지 않은 입금을 손으로 확인 처리합니다. */
export async function markPaidManually(formData: FormData) {
  await requireOwner();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const { data } = await db.from("orders").select("*").eq("id", id).maybeSingle();
  if (!data || data.status !== "pending") return;
  const order = data as Order;

  const { data: course } = await db
    .from("courses")
    .select("period_days")
    .eq("id", order.course_id)
    .maybeSingle();

  await db
    .from("orders")
    .update({
      status: "paid",
      pg_provider: "manual",
      pay_method: "직접 확인",
      paid_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id);

  await grantEnrollment({
    studentId: order.student_id,
    courseId: order.course_id,
    periodDays: course?.period_days ?? 90,
    source: "payment",
    orderId: order.id,
  });

  refresh("/admin/orders", "/admin", "/");
}

/**
 * 환불. 포트원으로 받은 결제는 PG 취소까지 같이 부릅니다.
 * PG 취소가 실패하면 우리 DB도 건드리지 않습니다 — 기록이 실제와 어긋나지 않도록.
 */
export async function refundOrder(formData: FormData) {
  await requireOwner();
  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim() || "학생 요청";
  if (!id) return;

  const { data } = await db.from("orders").select("*").eq("id", id).maybeSingle();
  if (!data || data.status !== "paid") return;
  const order = data as Order;

  if (order.pg_provider === "portone" && order.payment_id && LIVE_PAYMENTS) {
    const r = await cancelPayment(order.payment_id, reason);
    if (!r.ok) {
      await db.from("orders").update({ fail_reason: r.message }).eq("id", order.id);
      refresh("/admin/orders");
      return;
    }
  }

  await markRefunded(order, order.amount);
  refresh("/admin/orders", "/admin", "/");
}

export async function cancelOrder(formData: FormData) {
  await requireOwner();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await db
    .from("orders")
    .update({ status: "canceled", canceled_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending");
  refresh("/admin/orders");
}

export async function addCoupon(formData: FormData) {
  await requireOwner();
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const value = Math.max(0, Math.round(num(formData.get("value"))));
  if (!code || !value) return;

  const { data: clash } = await db.from("coupons").select("id").eq("code", code).maybeSingle();
  if (clash) return;

  const maxUses = Math.round(num(formData.get("max_uses"), 0));

  await db.from("coupons").insert({
    code,
    kind: String(formData.get("kind") ?? "percent") === "amount" ? "amount" : "percent",
    value,
    course_id: String(formData.get("course_id") ?? "") || null,
    max_uses: maxUses > 0 ? maxUses : null,
    expires_at: String(formData.get("expires_at") ?? "") || null,
    active: true,
  });
  refresh("/admin/orders");
}

export async function toggleCoupon(formData: FormData) {
  await requireOwner();
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  await db.from("coupons").update({ active: !active }).eq("id", id);
  refresh("/admin/orders");
}
