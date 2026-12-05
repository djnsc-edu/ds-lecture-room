"use server";

import { db } from "@/lib/supabase";
import { setSession } from "@/lib/session";

export type SignupState = { error: string; code?: string; name?: string };

function code6() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/** 겹치지 않는 수강 코드를 뽑습니다. */
async function freshCode() {
  for (let i = 0; i < 12; i++) {
    const c = code6();
    const { data } = await db.from("students").select("id").eq("access_code", c).maybeSingle();
    if (!data) return c;
  }
  return code6();
}

const onlyDigits = (s: string) => s.replace(/[^0-9]/g, "");

/**
 * 수강 신청서.
 *
 * 이메일 회원가입은 일부러 두지 않았습니다 (CLAUDE.md).
 * 이름과 연락처만 받고 6자리 수강 코드를 그 자리에서 발급합니다.
 * 다음부터는 이름 + 코드로 들어옵니다.
 */
export async function signup(_prev: SignupState, formData: FormData): Promise<SignupState> {
  const name = String(formData.get("name") ?? "").trim();
  const phone = onlyDigits(String(formData.get("phone") ?? ""));
  const parentPhone = onlyDigits(String(formData.get("parent_phone") ?? ""));
  const note = String(formData.get("note") ?? "").trim() || null;

  if (!name) return { error: "이름을 입력해 주세요." };
  if (phone.length < 10) return { error: "연락처를 정확히 입력해 주세요." };

  const phone_last4 = phone.slice(-4);

  // 같은 이름 + 같은 뒷자리면 이미 등록된 학생으로 봅니다.
  const { data: existing } = await db
    .from("students")
    .select("id, name, access_code, active")
    .eq("name", name)
    .eq("phone_last4", phone_last4)
    .maybeSingle();

  if (existing) {
    if (!existing.active) {
      return { error: "예전에 등록된 이력이 있습니다. 선생님께 문의해 주세요." };
    }
    await setSession("student", existing.id);
    return { error: "", code: existing.access_code, name: existing.name };
  }

  const access_code = await freshCode();
  const { data: created } = await db
    .from("students")
    .insert({
      name,
      phone,
      phone_last4,
      parent_phone: parentPhone || null,
      note,
      access_code,
      active: true,
      student_type: "online",
    })
    .select("id")
    .single();

  if (!created) return { error: "등록에 실패했습니다. 잠시 후 다시 시도해 주세요." };

  await setSession("student", created.id);
  return { error: "", code: access_code, name };
}
