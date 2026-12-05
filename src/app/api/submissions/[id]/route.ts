import { NextResponse } from "next/server";
import { db, type Task, type TaskSubmission } from "@/lib/supabase";
import { currentStudent } from "@/lib/student";
import { adminScope, courseInScope, currentAdmin } from "@/lib/teacher";
import { extOf, openFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** 제출한 과제 파일. 제출한 학생 본인과 그 강좌 담당 선생님(원장)만 엽니다. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = await db.from("task_submissions").select("*").eq("id", id).maybeSingle();
  const sub = (data ?? null) as TaskSubmission | null;
  if (!sub || !sub.storage_path) return new NextResponse("없는 파일입니다.", { status: 404 });

  let allowed = false;
  const admin = await currentAdmin();
  if (admin) {
    const { data: t } = await db.from("tasks").select("course_id").eq("id", sub.task_id).maybeSingle();
    allowed = !!t && courseInScope(await adminScope(admin), (t as Pick<Task, "course_id">).course_id);
  } else {
    const me = await currentStudent();
    if (!me) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(`/api/submissions/${id}`)}`, req.url));
    allowed = me.id === sub.student_id;
  }
  if (!allowed) return new NextResponse("열 수 있는 권한이 없습니다.", { status: 403 });

  const name = sub.file_name || `submission.${extOf(sub.storage_path)}`;
  const opened = await openFile(sub.storage_path, name);
  if (!opened) return new NextResponse("파일을 찾을 수 없습니다.", { status: 404 });
  if (opened.kind === "redirect") return NextResponse.redirect(opened.url);
  return new NextResponse(Buffer.from(opened.body), {
    headers: {
      "Content-Type": opened.contentType,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
