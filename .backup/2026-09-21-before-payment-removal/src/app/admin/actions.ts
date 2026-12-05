"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, type Order } from "@/lib/supabase";
import { getSession, setSession } from "@/lib/session";
import { syncLectureToEnrollees } from "@/lib/access";
import { cancelEnrollment, grantEnrollment, markRefunded } from "@/lib/enroll";
import { cancelPayment, LIVE_PAYMENTS } from "@/lib/payments";

export type AdminLoginState = { error: string };

export async function adminLogin(
  _prev: AdminLoginState,
  formData: FormData
): Promise<AdminLoginState> {
  const pw = String(formData.get("password") ?? "");
  const expected = process.env.ADMIN_PASSWORD || "";
  if (!expected) {
    return { error: "ADMIN_PASSWORD 가 설정되지 않았습니다. .env.local 을 확인해 주세요." };
  }
  if (pw !== expected) return { error: "비밀번호가 맞지 않습니다." };
  await setSession("admin", "admin");
  redirect("/admin");
}

export async function requireAdmin() {
  const s = await getSession();
  if (!s || s.role !== "admin") redirect("/admin/login");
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
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  await db.from("students").update({ active: !active }).eq("id", id);
  refresh("/admin/students");
}

export async function resetCode(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await db.from("students").update({ access_code: code6() }).eq("id", id);
  refresh("/admin/students");
}

/** 결제 없이 수강을 열어 줍니다 — 기존 1:1 수강생용. */
export async function grantCourse(formData: FormData) {
  await requireAdmin();
  const student_id = String(formData.get("student_id") ?? "");
  const course_id = String(formData.get("course_id") ?? "");
  if (!student_id || !course_id) return;

  const { data: course } = await db
    .from("courses")
    .select("period_days")
    .eq("id", course_id)
    .maybeSingle();

  await grantEnrollment({
    studentId: student_id,
    courseId: course_id,
    periodDays: Number(formData.get("period_days")) || course?.period_days || 90,
    source: "manual",
  });
  refresh("/admin/students", "/admin");
}

export async function revokeCourse(formData: FormData) {
  await requireAdmin();
  const student_id = String(formData.get("student_id") ?? "");
  const course_id = String(formData.get("course_id") ?? "");
  if (!student_id || !course_id) return;
  await cancelEnrollment(student_id, course_id);
  refresh("/admin/students", "/admin");
}

// ════════════════════════════════════════════════════════════════════
//  강좌
// ════════════════════════════════════════════════════════════════════

export async function addCourse(formData: FormData) {
  await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return;

  const typedSlug = String(formData.get("slug") ?? "").trim();
  let slug = typedSlug ? slugify(typedSlug) : slugify(title);

  const { data: clash } = await db.from("courses").select("id").eq("slug", slug).maybeSingle();
  if (clash) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

  const price = Math.max(0, Math.round(num(formData.get("price"))));
  const sale = Math.round(num(formData.get("sale_price"), -1));

  await db.from("courses").insert({
    slug,
    title,
    subject: String(formData.get("subject") ?? "").trim() || null,
    grade: String(formData.get("grade") ?? "").trim() || null,
    summary: String(formData.get("summary") ?? "").trim() || null,
    description: String(formData.get("description") ?? "").trim() || null,
    price,
    sale_price: sale >= 0 && sale < price ? sale : null,
    period_days: Math.max(1, Math.round(num(formData.get("period_days"), 90))),
    is_free: formData.get("is_free") === "on" || price === 0,
    is_published: formData.get("is_published") === "on",
  });
  refresh("/admin/courses", "/courses", "/admin");
}

export async function updateCourse(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("course_id") ?? "");
  if (!id) return;

  const price = Math.max(0, Math.round(num(formData.get("price"))));
  const sale = Math.round(num(formData.get("sale_price"), -1));

  await db
    .from("courses")
    .update({
      title: String(formData.get("title") ?? "").trim() || undefined,
      subject: String(formData.get("subject") ?? "").trim() || null,
      grade: String(formData.get("grade") ?? "").trim() || null,
      summary: String(formData.get("summary") ?? "").trim() || null,
      description: String(formData.get("description") ?? "").trim() || null,
      price,
      sale_price: sale >= 0 && sale < price ? sale : null,
      period_days: Math.max(1, Math.round(num(formData.get("period_days"), 90))),
      is_free: formData.get("is_free") === "on" || price === 0,
      is_published: formData.get("is_published") === "on",
    })
    .eq("id", id);
  refresh("/admin/courses", "/courses", "/admin");
}

// ════════════════════════════════════════════════════════════════════
//  강의
// ════════════════════════════════════════════════════════════════════

export async function addLecture(formData: FormData) {
  await requireAdmin();
  const lesson_no = Number(formData.get("lesson_no")) || 1;
  const title = String(formData.get("title") ?? "").trim();
  const lesson_date = String(formData.get("lesson_date") ?? "");
  const video = parseVideo(String(formData.get("vimeo_id") ?? ""));
  const duration_sec = Math.round((Number(formData.get("duration_min")) || 50) * 60);
  const due_date = String(formData.get("due_date") ?? "") || null;
  const course_id = String(formData.get("course_id") ?? "") || null;
  const studentIds = formData.getAll("students").map(String).filter(Boolean);

  if (!title || !lesson_date || !video) return;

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
    })
    .select("id")
    .single();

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
  await requireAdmin();
  const id = String(formData.get("lecture_id") ?? "");
  if (!id) return;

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
  patch.is_preview = formData.get("is_preview") === "on";

  const course_id = String(formData.get("course_id") ?? "");
  if (course_id !== "") patch.course_id = course_id === "none" ? null : course_id;

  const raw = String(formData.get("vimeo_id") ?? "").trim();
  if (raw) {
    const video = parseVideo(raw);
    if (!video) return; // 알아볼 수 없는 링크면 아무것도 바꾸지 않습니다
    patch.source = video.source;
    patch.vimeo_id = video.id;
  }

  await db.from("lectures").update(patch).eq("id", id);

  if (typeof patch.course_id === "string") {
    await syncLectureToEnrollees(id, patch.course_id);
  }

  refresh("/admin/lectures", "/admin", "/");
}

export async function updateAssignments(formData: FormData) {
  await requireAdmin();
  const lecture_id = String(formData.get("lecture_id") ?? "");
  const due_date = String(formData.get("due_date") ?? "") || null;
  const wanted = new Set(formData.getAll("students").map(String).filter(Boolean));
  if (!lecture_id) return;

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

export async function addMaterial(formData: FormData) {
  await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  const url = String(formData.get("url") ?? "").trim();
  const lecture_id = String(formData.get("lecture_id") ?? "") || null;
  const course_id = String(formData.get("course_id") ?? "") || null;
  if (!title || !url) return;
  if (!/^https?:\/\//i.test(url)) return;

  await db.from("materials").insert({
    title,
    url,
    lecture_id,
    course_id,
    kind: /\.pdf($|\?)/i.test(url) ? "pdf" : "link",
  });
  refresh("/admin/lectures", "/admin/courses");
}

export async function deleteMaterial(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await db.from("materials").delete().eq("id", id);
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
  await requireAdmin();
  const lecture_id = String(formData.get("lecture_id") ?? "");
  const text = String(formData.get("text") ?? "");
  if (!lecture_id) return;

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
  await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!title || !body) return;
  await db.from("notices").insert({
    title,
    body,
    pinned: formData.get("pinned") === "on",
    course_id: String(formData.get("course_id") ?? "") || null,
  });
  refresh("/admin/notices", "/notices", "/");
}

export async function deleteNotice(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await db.from("notices").delete().eq("id", id);
  refresh("/admin/notices", "/notices", "/");
}

export async function answerQuestion(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const answer = String(formData.get("answer") ?? "").trim();
  if (!id || !answer) return;
  await db
    .from("questions")
    .update({ answer, answered_at: new Date().toISOString() })
    .eq("id", id);
  refresh("/admin/qna", "/qna");
}

// ════════════════════════════════════════════════════════════════════
//  결제
// ════════════════════════════════════════════════════════════════════

/** 계좌이체처럼 PG를 거치지 않은 입금을 손으로 확인 처리합니다. */
export async function markPaidManually(formData: FormData) {
  await requireAdmin();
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
  await requireAdmin();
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
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await db
    .from("orders")
    .update({ status: "canceled", canceled_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending");
  refresh("/admin/orders");
}

// ════════════════════════════════════════════════════════════════════
//  쿠폰
// ════════════════════════════════════════════════════════════════════

export async function addCoupon(formData: FormData) {
  await requireAdmin();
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
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  await db.from("coupons").update({ active: !active }).eq("id", id);
  refresh("/admin/orders");
}
