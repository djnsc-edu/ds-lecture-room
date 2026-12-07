import Link from "next/link";
import { notFound } from "next/navigation";
import SiteHeader from "@/app/SiteHeader";
import Player from "./Player";
import QuizPanel from "./QuizPanel";
import AskBox, { type QnaItem } from "./AskBox";
import { requireStudent } from "@/lib/student";
import { checkAccess } from "@/lib/access";
import {
  db,
  type Course,
  type Lecture,
  type Material,
  type Question,
  type Quiz,
  type Student,
  type QuizAttempt,
  type QuizQuestion,
  type Teacher,
} from "@/lib/supabase";
import { COMPLETE_THRESHOLD, fmtClock, fmtDate, maskName, materialHref, materialLabel, materialAction, materialLinkProps, percentOf } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function LecturePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const me = await requireStudent(`/lecture/${id}`);

  const { data: row } = await db.from("lectures").select("*").eq("id", id).maybeSingle();
  if (!row) notFound();
  const lecture = row as Lecture;

  // 접근 검증 ① — 재생 페이지. API 쪽에서 한 번 더 봅니다.
  const access = await checkAccess(me.id, lecture);
  if (!access.ok) {
    return <NoAccess reason={access.reason} lecture={lecture} student={me} />;
  }

  const [progRes, matRes, quizRes, courseRes, qnaRes] = await Promise.all([
    db
      .from("progress")
      .select("watched_sec, last_position_sec")
      .eq("student_id", me.id)
      .eq("lecture_id", id)
      .maybeSingle(),
    db.from("materials").select("*").eq("lecture_id", id),
    db.from("quizzes").select("*").eq("lecture_id", id).maybeSingle(),
    lecture.course_id
      ? db.from("courses").select("*").eq("id", lecture.course_id).maybeSingle()
      : Promise.resolve({ data: null }),
    // 회차 질문판 — 내 질문 + 다른 학생의 공개 질문. 이름은 아래에서 가립니다.
    db.from("questions").select("*").eq("lecture_id", id),
  ]);

  const watched = progRes.data?.watched_sec ?? 0;
  const startAt = progRes.data?.last_position_sec ?? 0;
  const pct = percentOf(watched, lecture.duration_sec);

  const materials = (matRes.data ?? []) as Material[];
  const quiz = (quizRes.data ?? null) as Quiz | null;
  const course = (courseRes?.data ?? null) as Course | null;
  const questions = ((qnaRes.data ?? []) as Question[]).filter(
    (q) => q.student_id === me.id || !q.is_private
  );

  // 다른 학생 이름은 가려서 붙입니다. 임베드 문법 대신 두 번 질의해서 코드에서 합칩니다.
  const authorIds = [...new Set(questions.map((q) => q.student_id).filter((sid) => sid !== me.id))];
  const { data: authorRows } = authorIds.length
    ? await db.from("students").select("id, name").in("id", authorIds)
    : { data: [] };
  const authorName = new Map(((authorRows ?? []) as Student[]).map((s) => [s.id, s.name]));

  // 답한 선생님 이름 (여러 선생님 체제)
  const teacherIds = [...new Set(questions.map((q) => q.answered_by).filter(Boolean))] as string[];
  const { data: teacherRows } = teacherIds.length
    ? await db.from("teachers").select("id, name").in("id", teacherIds)
    : { data: [] };
  const teacherName = new Map(((teacherRows ?? []) as Pick<Teacher, "id" | "name">[]).map((t) => [t.id, t.name]));

  const qnaItems: QnaItem[] = questions.map((q) => {
    const mine = q.student_id === me.id;
    return {
      ...q,
      is_private: !!q.is_private,
      at_sec: q.at_sec ?? null,
      mine,
      author: mine ? me.name : maskName(authorName.get(q.student_id) ?? "수강생"),
      answerer: (q.answered_by && teacherName.get(q.answered_by)) || null,
    };
  });

  let quizQuestions: QuizQuestion[] = [];
  let lastAttempt: QuizAttempt | null = null;
  if (quiz) {
    const [{ data: qs }, { data: attempts }] = await Promise.all([
      db.from("quiz_questions").select("*").eq("quiz_id", quiz.id).order("seq"),
      db
        .from("quiz_attempts")
        .select("*")
        .eq("quiz_id", quiz.id)
        .eq("student_id", me.id)
        .order("submitted_at", { ascending: false })
        .limit(1),
    ]);
    quizQuestions = (qs ?? []) as QuizQuestion[];
    lastAttempt = ((attempts ?? []) as QuizAttempt[])[0] ?? null;
  }

  return (
    <>
      <SiteHeader student={me} />

      <div className="wrap stack">
        <Link href={course ? `/courses/${course.slug}` : "/"} className="back">
          ← {course ? course.title : "회차 목록으로"}
        </Link>

        <div className="player-grid">
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <Player
                lectureId={lecture.id}
                source={lecture.source ?? "vimeo"}
                videoId={lecture.vimeo_id}
                watermark={`${me.name} · ${me.phone_last4}`}
                startAt={startAt}
              />
              {startAt > 30 && pct < COMPLETE_THRESHOLD * 100 && (
                <div className="resume">
                  지난번에 <strong>{fmtClock(startAt)}</strong>까지 보셨습니다. 그 지점부터 시작합니다.
                </div>
              )}
            </div>

            {lecture.summary && (
              <div className="panel">
                <div className="panel-head"><h2>이번 시간에 다룬 것</h2></div>
                <p className="prose">{lecture.summary}</p>
              </div>
            )}

            {quiz && quizQuestions.length > 0 && (
              <QuizPanel
                quizId={quiz.id}
                title={quiz.title}
                passScore={quiz.pass_score}
                questions={quizQuestions.map((q) => ({
                  id: q.id,
                  seq: q.seq,
                  body: q.body,
                  choices: Array.isArray(q.choices) ? q.choices : [],
                }))}
                previous={
                  lastAttempt
                    ? { score: lastAttempt.score, passed: lastAttempt.passed }
                    : null
                }
              />
            )}

            <AskBox lectureId={lecture.id} items={qnaItems} />
          </div>

          <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="panel">
              <div className="panel-head">
                <h2>{lecture.lesson_no}회차 · {lecture.title}</h2>
              </div>
              <dl className="side-list">
                <div className="kv">
                  <dt>수업일</dt>
                  <dd>{fmtDate(lecture.lesson_date)}</dd>
                </div>
                <div className="kv">
                  <dt>길이</dt>
                  <dd className="num">{Math.round(lecture.duration_sec / 60)}분</dd>
                </div>
                {access.dueDate && (
                  <div className="kv">
                    <dt>시청 기한</dt>
                    <dd>{fmtDate(access.dueDate)}</dd>
                  </div>
                )}
                {access.expiresAt && (
                  <div className="kv">
                    <dt>수강 종료</dt>
                    <dd>{fmtDate(access.expiresAt.slice(0, 10))}</dd>
                  </div>
                )}
              </dl>
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2>수업 자료</h2>
                {course ? (
                  <Link href={`/courses/${course.slug}/files`} className="btn-link">자료실 →</Link>
                ) : (
                  <span className="meta">{materials.length}개</span>
                )}
              </div>
              {materials.length === 0 ? (
                <p className="empty" style={{ padding: "22px 16px" }}>
                  이 회차에는 첨부된 자료가 없습니다.
                </p>
              ) : (
                <div className="side-list">
                  {materials.map((m) => (
                    <a
                      key={m.id}
                      className="kv material"
                      href={materialHref(m)}
                      {...materialLinkProps(m)}
                    >
                      <dt>{m.title}</dt>
                      <dd>{materialLabel(m)} · {materialAction(m)}</dd>
                    </a>
                  ))}
                </div>
              )}
            </div>

            <p className="fineprint">
              화면에 표시되는 이름은 수강생 본인 확인용입니다.
              영상의 외부 공유·복제는 금지되어 있습니다.
            </p>
          </aside>
        </div>
      </div>
    </>
  );
}

/** 배정도 수강도 없을 때 — 무엇을 하면 되는지 알려 줍니다. */
async function NoAccess({
  reason,
  lecture,
  student,
}: {
  reason: "none" | "expired";
  lecture: Lecture;
  student: { name: string };
}) {
  const { data } = lecture.course_id
    ? await db.from("courses").select("*").eq("id", lecture.course_id).maybeSingle()
    : { data: null };
  const course = data as Course | null;

  return (
    <>
      <SiteHeader student={student} />
      <div className="wrap stack narrow">
        <div className="panel">
          <div className="panel-head">
            <h2>{reason === "expired" ? "수강 기간이 끝났습니다" : "아직 수강 중이 아닙니다"}</h2>
          </div>
          <div className="empty">
            <p>
              {reason === "expired"
                ? "선생님께 말씀하시면 기간을 늘려 드립니다. 시청 기록은 그대로 남아 있습니다."
                : "이 회차는 선생님이 열어 준 학생만 볼 수 있습니다."}
            </p>
            {course && (
              <p style={{ marginTop: 14 }}>
                <Link href={`/courses/${course.slug}`} className="btn">
                  {course.title} 보러 가기
                </Link>
              </p>
            )}
            <p style={{ marginTop: 10 }}>
              <Link href="/courses" className="btn-link">강좌 목록 →</Link>
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
