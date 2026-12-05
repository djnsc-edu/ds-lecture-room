"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { setSession } from "@/lib/session";
import { getPendingLink, setPendingLink, clearPendingLink, MAX_LINK_TRIES, type PendingLink } from "@/lib/auth-link";

function code6() {
  return String(Math.floor(100000 + Math.random() * 900000));
}
async function freshCode() {
  for (let i = 0; i < 12; i++) {
    const c = code6();
    const { data } = await db.from("students").select("id").eq("access_code", c).maybeSingle();
    if (!data) return c;
  }
  return code6();
}
const onlyDigits = (s: string) => s.replace(/[^0-9]/g, "");
function safeNext(raw: string) {
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/my";
  return raw;
}

/** 연결 화면으로 오류를 안고 돌아갑니다. 시도 횟수를 올리고, 넘치면 처음부터 다시. */
async function fail(pending: PendingLink, msg: string, next: string): Promise<never> {
  const tries = pending.tries + 1;
  if (tries >= MAX_LINK_TRIES) {
    await clearPendingLink();
    redirect("/login?e=toomany");
  }
  await setPendingLink({ email: pending.email, name: pending.name, tries });
  const q = new URLSearchParams({ e: msg });
  if (next !== "/my") q.set("next", next);
  redirect(`/login/link?${q.toString()}`);
}

/** 이미 수강 중인 학생이면: 수강 코드로 이 Google 이메일을 그 학생에 연결합니다. */
export async function linkByCode(formData: FormData) {
  const pending = await getPendingLink();
  if (!pending) redirect("/login");
  const next = safeNext(String(formData.get("next") ?? "/my"));
  const code = onlyDigits(String(formData.get("code") ?? "")).slice(0, 6);

  if (code.length !== 6) await fail(pending, "6자리 수강 코드를 입력해 주세요.", next);

  const { data: student } = await db
    .from("students")
    .select("id, active, email")
    .eq("access_code", code)
    .maybeSingle();
  if (!student || !student.active) await fail(pending, "맞는 수강 코드가 없습니다. 선생님께 확인해 주세요.", next);
  if (student.email && student.email.toLowerCase() !== pending.email) {
    await fail(pending, "이 수강 코드는 이미 다른 계정에 연결돼 있습니다.", next);
  }
  // 이 Google 이메일이 다른 학생에 이미 붙어 있으면 막습니다(한 이메일 = 한 학생).
  const { data: clash } = await db
    .from("students")
    .select("id")
    .eq("email", pending.email)
    .neq("id", student.id)
    .maybeSingle();
  if (clash) await fail(pending, "이 Google 계정은 이미 다른 학생과 연결돼 있습니다.", next);

  await db.from("students").update({ email: pending.email }).eq("id", student.id);
  await clearPendingLink();
  await setSession("student", student.id);
  redirect(next);
}

/** 수강 코드가 없는 신규: 온라인 전용 학생을 만들고 이 Google 이메일을 연결합니다. */
export async function createOnline(formData: FormData) {
  const pending = await getPendingLink();
  if (!pending) redirect("/login");
  const next = safeNext(String(formData.get("next") ?? "/my"));
  const name = (String(formData.get("name") ?? "").trim() || pending.name || "학생").slice(0, 40);
  const phone = onlyDigits(String(formData.get("phone") ?? ""));
  const parentPhone = onlyDigits(String(formData.get("parent_phone") ?? ""));

  if (phone.length < 10) await fail(pending, "학생 연락처를 정확히 입력해 주세요.", next);

  // 같은 이메일이 이미 있으면 그 학생으로(중복 생성 방지).
  const { data: dup } = await db.from("students").select("id, active").eq("email", pending.email).maybeSingle();
  if (dup) {
    await clearPendingLink();
    if (dup.active) {
      await setSession("student", dup.id);
      redirect(next);
    }
    redirect("/login?e=inactive");
  }

  const access_code = await freshCode();
  const { data: created } = await db
    .from("students")
    .insert({
      name,
      email: pending.email,
      phone,
      phone_last4: phone.slice(-4),
      parent_phone: parentPhone || null,
      access_code,
      active: true,
      student_type: "online",
    })
    .select("id")
    .single();

  await clearPendingLink();
  if (!created) redirect("/login?e=google");
  await setSession("student", created.id);
  redirect(next);
}
