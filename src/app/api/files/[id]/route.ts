import { NextResponse } from "next/server";
import { db, type Material } from "@/lib/supabase";
import { getSession } from "@/lib/session";
import { currentStudent } from "@/lib/student";
import { checkAccess } from "@/lib/access";
import { extOf, openFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * 올려 둔 수업 자료를 내려받는 유일한 길입니다.
 * 파일은 비공개 버킷에 있어서 이 경로를 거쳐야만 열립니다.
 *   - 회차 자료: 그 회차를 볼 자격(checkAccess)이 있어야 합니다 — 영상과 같은 기준
 *   - 강좌 자료: 그 강좌 수강이 유효해야 합니다 — 강좌 화면과 같은 기준
 *   - 선생님(관리자 세션)은 항상 열 수 있습니다
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const { data } = await db.from("materials").select("*").eq("id", id).maybeSingle();
  const m = (data ?? null) as Material | null;
  if (!m) return new NextResponse("없는 자료입니다.", { status: 404 });
  if (!m.storage_path) return NextResponse.redirect(m.url); // 외부 링크 자료

  const session = await getSession();
  const isAdmin = session?.role === "admin";

  if (!isAdmin) {
    const me = await currentStudent();
    if (!me) {
      return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(`/api/files/${id}`)}`, _req.url));
    }
    const allowed = await studentMayOpen(me.id, m);
    if (!allowed) return new NextResponse("이 자료를 볼 수 있는 수강 자격이 없습니다.", { status: 403 });
  }

  const ext = extOf(m.storage_path);
  const downloadName = ext && !m.title.toLowerCase().endsWith(`.${ext}`) ? `${m.title}.${ext}` : m.title;
  const opened = await openFile(m.storage_path, downloadName);
  if (!opened) return new NextResponse("파일을 찾을 수 없습니다.", { status: 404 });

  if (opened.kind === "redirect") return NextResponse.redirect(opened.url);
  return new NextResponse(Buffer.from(opened.body), {
    headers: {
      "Content-Type": opened.contentType,
      // 자료는 내려받게 한다 — Supabase 서명 주소(`openFile` 의 download 옵션)와 같은 attachment 동작.
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}

async function studentMayOpen(studentId: string, m: Material) {
  if (m.lecture_id) {
    const { data: lecture } = await db
      .from("lectures")
      .select("id, course_id, is_preview")
      .eq("id", m.lecture_id)
      .maybeSingle();
    if (!lecture) return false;
    return (await checkAccess(studentId, lecture)).ok;
  }
  if (m.course_id) {
    const { data: e } = await db
      .from("enrollments")
      .select("status, expires_at")
      .eq("student_id", studentId)
      .eq("course_id", m.course_id)
      .maybeSingle();
    return (
      e?.status === "active" &&
      (!e.expires_at || new Date(e.expires_at).getTime() > Date.now())
    );
  }
  return false;
}
