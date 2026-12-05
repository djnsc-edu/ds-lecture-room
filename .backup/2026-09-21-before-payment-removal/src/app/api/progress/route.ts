import { getSession } from "@/lib/session";
import { db } from "@/lib/supabase";
import { checkAccess } from "@/lib/access";

/** 한 번에 인정하는 최대 시청 시간(초). 위조된 큰 값을 막습니다. */
const MAX_DELTA = 120;

export async function POST(req: Request) {
  const s = await getSession();
  if (!s || s.role !== "student") {
    return new Response("unauthorized", { status: 401 });
  }

  let payload: { lectureId?: string; delta?: number; position?: number };
  try {
    payload = await req.json();
  } catch {
    return new Response("bad request", { status: 400 });
  }

  const lectureId = String(payload.lectureId ?? "");
  if (!lectureId) return new Response("bad request", { status: 400 });

  const { data: lecture } = await db
    .from("lectures")
    .select("id, course_id, is_preview, duration_sec")
    .eq("id", lectureId)
    .maybeSingle();
  if (!lecture) return new Response("not found", { status: 404 });

  // 접근 검증 ② — 재생 페이지를 건너뛴 직접 호출을 막습니다.
  const access = await checkAccess(s.sid, lecture);
  if (!access.ok) return new Response("forbidden", { status: 403 });

  const delta = Math.max(0, Math.min(MAX_DELTA, Math.floor(Number(payload.delta) || 0)));
  const position = Math.max(0, Math.floor(Number(payload.position) || 0));

  const { data: existing } = await db
    .from("progress")
    .select("watched_sec")
    .eq("student_id", s.sid)
    .eq("lecture_id", lectureId)
    .maybeSingle();

  // 누적 방식은 그대로 둡니다 — 실제로 재생된 시간만 더합니다.
  // 여러 번 돌려 본 학생의 기록도 지우지 않기 위해 상한을 두지 않습니다.
  const watched_sec = (existing?.watched_sec ?? 0) + delta;

  await db.from("progress").upsert(
    {
      student_id: s.sid,
      lecture_id: lectureId,
      watched_sec,
      last_position_sec: position,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "student_id,lecture_id" }
  );

  return Response.json({ ok: true, watched_sec });
}
