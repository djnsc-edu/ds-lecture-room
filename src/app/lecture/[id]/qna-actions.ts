"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { currentStudent } from "@/lib/student";
import { checkAccess } from "@/lib/access";

/**
 * 재생 화면(또는 /qna)에서 질문을 남깁니다.
 * 회차 질문은 기본적으로 같은 회차를 보는 학생 모두에게 댓글처럼 보이고,
 * "선생님만 보기"를 켜면 본인과 선생님만 봅니다. 영상 시점(at_sec)은 회차 질문에만 붙습니다.
 */
export async function askQuestion(formData: FormData) {
  const me = await currentStudent();
  if (!me) return;

  const lectureId = String(formData.get("lecture_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return;

  const atRaw = String(formData.get("at_sec") ?? "").trim();
  const atSec = lectureId && /^\d{1,6}$/.test(atRaw) ? Number(atRaw) : null;
  const isPrivate = formData.get("is_private") === "on";

  if (lectureId) {
    const { data: lecture } = await db
      .from("lectures")
      .select("id, course_id, is_preview")
      .eq("id", lectureId)
      .maybeSingle();
    if (!lecture) return;
    const access = await checkAccess(me.id, lecture);
    if (!access.ok) return;
  }

  await db.from("questions").insert({
    student_id: me.id,
    lecture_id: lectureId || null,
    body: body.slice(0, 2000),
    at_sec: atSec,
    is_private: isPrivate,
  });

  revalidatePath(`/lecture/${lectureId}`);
  revalidatePath("/qna");
}

/** 내가 남긴 질문 중 아직 답변이 없는 것만 지울 수 있습니다. 답변이 달린 질문은 다른 학생에게도 자료라서 남깁니다. */
export async function deleteQuestion(formData: FormData) {
  const me = await currentStudent();
  if (!me) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const { data } = await db
    .from("questions")
    .select("id, student_id, lecture_id, answer")
    .eq("id", id)
    .maybeSingle();
  if (!data || data.student_id !== me.id || data.answer) return;

  await db.from("questions").delete().eq("id", id);

  if (data.lecture_id) revalidatePath(`/lecture/${data.lecture_id}`);
  revalidatePath("/qna");
}
