import Link from "next/link";
import Nav from "../Nav";
import { answerQuestion } from "../actions";
import { db, pageAll, type Lecture, type Question, type Student, type Teacher } from "@/lib/supabase";
import { fmtClock, fmtDateTime } from "@/lib/config";
import { adminScope, lectureInScope, requireAdmin } from "@/lib/teacher";

export const dynamic = "force-dynamic";

export default async function AdminQna() {
  const admin = await requireAdmin();
  const scope = await adminScope(admin);

  // 답변 대기는 전부, 답변 완료는 최근 100개만 — 질문이 쌓여도 화면이 무거워지지 않게
  const [waitingAll, answeredRecent, { data: teachers }] = await Promise.all([
    pageAll<Question>(() => db.from("questions").select("*").is("answer", null).order("created_at", { ascending: false })),
    db.from("questions").select("*").not("answer", "is", null).order("created_at", { ascending: false }).limit(100),
    db.from("teachers").select("id, name"),
  ]);
  // 회차 질문은 그 회차 담당 선생님에게, 회차 없는 일반 질문은 원장에게만 보입니다.
  const list = [...waitingAll, ...((answeredRecent.data ?? []) as Question[])].filter((q) => lectureInScope(scope, q.lecture_id));
  const sids = [...new Set(list.map((q) => q.student_id))];
  const lids = [...new Set(list.map((q) => q.lecture_id).filter(Boolean))] as string[];
  const [{ data: students }, { data: lectures }] = await Promise.all([
    sids.length ? db.from("students").select("id, name").in("id", sids) : Promise.resolve({ data: [] }),
    lids.length ? db.from("lectures").select("id, lesson_no, title").in("id", lids) : Promise.resolve({ data: [] }),
  ]);
  const teacherName = new Map(((teachers ?? []) as Pick<Teacher, "id" | "name">[]).map((t) => [t.id, t.name]));
  const nameOf = new Map(((students ?? []) as Student[]).map((s) => [s.id, s.name]));
  const lectureOf = new Map(
    ((lectures ?? []) as Lecture[]).map((l) => [l.id, `${l.lesson_no}회차 · ${l.title}`])
  );

  const waiting = list.filter((q) => !q.answer);
  const answered = list.filter((q) => q.answer);

  return (
    <>
      <Nav current="qna" badge={waiting.length} />
      <div className="wrap stack">
        <div className="panel">
          <div className="panel-head">
            <h2>답변 대기</h2>
            <span className="meta">{waiting.length}개</span>
          </div>

          {waiting.length === 0 ? (
            <p className="empty">답변을 기다리는 질문이 없습니다.</p>
          ) : (
            waiting.map((q) => (
              <div key={q.id} className="admin-row">
                <div className="qna-head">
                  <b>{nameOf.get(q.student_id) ?? "알 수 없음"}</b>
                  {q.lecture_id && lectureOf.get(q.lecture_id) && (
                    <Link href={`/lecture/${q.lecture_id}`} className="qna-src">
                      {lectureOf.get(q.lecture_id)}
                    </Link>
                  )}
                  {q.at_sec != null && <span className="qna-at num">▶ {fmtClock(q.at_sec)}</span>}
                  {q.is_private ? (
                    <span className="qna-lock">🔒 학생 본인만 봄</span>
                  ) : q.lecture_id ? (
                    <span className="qna-lock">공개 · 같은 회차 학생 모두에게 보임</span>
                  ) : null}
                  <span className="qna-when">{fmtDateTime(q.created_at)}</span>
                </div>
                <p className="qna-q">{q.body}</p>
                <form action={answerQuestion} className="ask-form">
                  <input type="hidden" name="id" value={q.id} />
                  <textarea
                    name="answer"
                    rows={3}
                    placeholder={
                      q.is_private || !q.lecture_id
                        ? "답변을 적어 주세요."
                        : "답변을 적어 주세요. 이 회차를 보는 다른 학생들에게도 보입니다."
                    }
                    required
                  />
                  <button className="btn" type="submit">답변 등록</button>
                </form>
              </div>
            ))
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>답변한 질문</h2>
            <span className="meta">{answered.length}개</span>
          </div>

          {answered.length === 0 ? (
            <p className="empty">아직 답변한 질문이 없습니다.</p>
          ) : (
            <div className="qna-list">
              {answered.map((q) => (
                <div key={q.id} className="qna-item">
                  <div className="qna-head">
                    <b>{nameOf.get(q.student_id) ?? "알 수 없음"}</b>
                    {q.lecture_id && lectureOf.get(q.lecture_id) && (
                      <Link href={`/lecture/${q.lecture_id}`} className="qna-src">
                        {lectureOf.get(q.lecture_id)}
                      </Link>
                    )}
                    {q.at_sec != null && <span className="qna-at num">▶ {fmtClock(q.at_sec)}</span>}
                    {q.is_private && <span className="qna-lock">🔒</span>}
                    <span className="qna-when">{fmtDateTime(q.created_at)}</span>
                  </div>
                  <p className="qna-q">{q.body}</p>
                  <p className="qna-a">
                    <b className="qna-a-who">
                      {q.answered_by && teacherName.get(q.answered_by)
                        ? `${teacherName.get(q.answered_by)} 선생님`
                        : "선생님"}
                    </b>
                    {q.answer}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
