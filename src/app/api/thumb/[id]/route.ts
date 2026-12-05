import { db } from "@/lib/supabase";
import { openFile } from "@/lib/storage";

/**
 * 직접 올린 영상 썸네일을 공개로 내줍니다.
 * 썸네일은 공개 메인에서 비로그인에게도 보이는 홍보용 이미지라 자격 확인이 없습니다.
 * (영상·자료는 여전히 checkAccess 로만 열립니다 — 썸네일만 공개)
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = await db.from("lectures").select("thumbnail_path").eq("id", id).maybeSingle();
  if (!data?.thumbnail_path) return new Response("not found", { status: 404 });

  const opened = await openFile(data.thumbnail_path, "thumbnail", true);
  if (!opened) return new Response("not found", { status: 404 });
  if (opened.kind === "redirect") return Response.redirect(opened.url, 302);
  return new Response(new Uint8Array(opened.body), {
    headers: { "Content-Type": opened.contentType, "Cache-Control": "public, max-age=3600" },
  });
}
