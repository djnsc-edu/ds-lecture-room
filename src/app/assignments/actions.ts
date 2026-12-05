"use server";

import { revalidatePath } from "next/cache";
import { db, type Task, type TaskSubmission } from "@/lib/supabase";
import { currentStudent } from "@/lib/student";
import { ALLOWED_TYPES, MAX_FILE_BYTES, extOf, putFile, removeFile } from "@/lib/storage";

/**
 * 과제 제출. 글이나 파일 중 하나는 있어야 합니다.
 * 채점 전까지는 다시 제출해 덮어쓸 수 있고, 채점된 뒤에는 잠깁니다.
 * 자격: 그 과제 강좌를 수강 중이거나(enrollments active) 그 강좌 회차를 배정받은 학생.
 */
export async function submitTask(formData: FormData) {
  const me = await currentStudent();
  if (!me) return;

  const taskId = String(formData.get("task_id") ?? "");
  const body = String(formData.get("body") ?? "").trim().slice(0, 4000);
  const file = formData.get("file");
  const hasFile = file instanceof File && file.size > 0;
  if (!taskId || (!body && !hasFile)) return;

  const { data: t } = await db.from("tasks").select("*").eq("id", taskId).maybeSingle();
  const task = (t ?? null) as Task | null;
  if (!task) return;
  if (!(await mayWork(me.id, task.course_id))) return;

  const { data: prev } = await db
    .from("task_submissions")
    .select("*")
    .eq("task_id", taskId)
    .eq("student_id", me.id)
    .maybeSingle();
  const existing = (prev ?? null) as TaskSubmission | null;
  if (existing?.graded_at) return; // 채점된 과제는 잠깁니다

  let storage_path: string | null = existing?.storage_path ?? null;
  let file_name: string | null = existing?.file_name ?? null;
  let size_bytes: number | null = existing?.size_bytes ?? null;

  if (hasFile) {
    if (!task.allow_file) return;
    const ext = extOf(file.name);
    if (!ALLOWED_TYPES[ext] || file.size > MAX_FILE_BYTES) return;
    const path = `submissions/${taskId}/${me.id}/${Date.now().toString(36)}.${ext}`;
    await putFile(path, new Uint8Array(await file.arrayBuffer()), ALLOWED_TYPES[ext]);
    if (existing?.storage_path) await removeFile(existing.storage_path);
    storage_path = path;
    file_name = file.name;
    size_bytes = file.size;
  }

  const row = {
    task_id: taskId,
    student_id: me.id,
    body: body || existing?.body || null,
    storage_path,
    file_name,
    size_bytes,
    submitted_at: new Date().toISOString(),
  };
  if (existing) await db.from("task_submissions").update(row).eq("id", existing.id);
  else await db.from("task_submissions").insert(row);

  revalidatePath("/assignments");
  revalidatePath("/grades");
}

async function mayWork(studentId: string, courseId: string) {
  const { data: e } = await db
    .from("enrollments")
    .select("status, expires_at")
    .eq("student_id", studentId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (e?.status === "active" && (!e.expires_at || new Date(e.expires_at).getTime() > Date.now())) return true;
  const { data: lectures } = await db.from("lectures").select("id").eq("course_id", courseId);
  const ids = ((lectures ?? []) as { id: string }[]).map((l) => l.id);
  if (!ids.length) return false;
  const { data: a } = await db
    .from("assignments")
    .select("id")
    .eq("student_id", studentId)
    .in("lecture_id", ids)
    .limit(1);
  return !!(a && a.length);
}
