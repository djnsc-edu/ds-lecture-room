"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { currentStudent } from "@/lib/student";
import { currentAdmin } from "@/lib/teacher";

/**
 * 자유게시판(커뮤니티) 서버 액션.
 * 로그인한 학생이 글·댓글을 남깁니다. 본인 글/댓글은 본인이, 부적절한 글은 관리자가 지웁니다.
 * 글쓴이 이름은 화면에서 maskName 으로 가려 내려보냅니다(여기서는 자격만 봅니다).
 */

export async function createPost(formData: FormData) {
  const me = await currentStudent();
  if (!me) return;

  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!title || !body) return;

  await db.from("posts").insert({
    student_id: me.id,
    title: title.slice(0, 120),
    body: body.slice(0, 4000),
  });
  revalidatePath("/community");
}

/** 본인 글이거나 관리자면 삭제. 댓글은 외래키 cascade 로 함께 지워집니다. */
export async function deletePost(formData: FormData) {
  const me = await currentStudent();
  const admin = me ? null : await currentAdmin();
  if (!me && !admin) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const { data } = await db.from("posts").select("id, student_id").eq("id", id).maybeSingle();
  if (!data) return;
  if (!admin && data.student_id !== me!.id) return;

  await db.from("posts").delete().eq("id", id);
  revalidatePath("/community");
}

export async function addComment(formData: FormData) {
  const me = await currentStudent();
  if (!me) return;

  const postId = String(formData.get("post_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!postId || !body) return;

  const { data: post } = await db.from("posts").select("id").eq("id", postId).maybeSingle();
  if (!post) return;

  await db.from("post_comments").insert({
    post_id: postId,
    student_id: me.id,
    body: body.slice(0, 2000),
  });
  revalidatePath(`/community/${postId}`);
}

/** 본인 댓글이거나 관리자면 삭제. */
export async function deleteComment(formData: FormData) {
  const me = await currentStudent();
  const admin = me ? null : await currentAdmin();
  if (!me && !admin) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const { data } = await db.from("post_comments").select("id, post_id, student_id").eq("id", id).maybeSingle();
  if (!data) return;
  if (!admin && data.student_id !== me!.id) return;

  await db.from("post_comments").delete().eq("id", id);
  revalidatePath(`/community/${data.post_id}`);
}
