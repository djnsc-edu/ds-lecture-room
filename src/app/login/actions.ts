"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { setSession } from "@/lib/session";

export type LoginState = { error: string };

/** 열어 줄 수 있는 목적지인지 확인합니다 (외부 주소로 튕기지 않게). 로그인 후 기본은 내 강의실. */
function safeNext(raw: string) {
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/my";
  return raw;
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const name = String(formData.get("name") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  const next = safeNext(String(formData.get("next") ?? "/my"));

  if (!name || !code) return { error: "이름과 코드를 모두 입력해 주세요." };

  const { data } = await db
    .from("students")
    .select("id, name, active")
    .eq("access_code", code)
    .maybeSingle();

  if (!data || data.name !== name) {
    return { error: "이름 또는 코드가 맞지 않습니다. 다시 확인해 주세요." };
  }
  if (!data.active) {
    return { error: "현재 수강 중이 아닙니다. 선생님께 문의해 주세요." };
  }

  await setSession("student", data.id);
  redirect(next);
}
