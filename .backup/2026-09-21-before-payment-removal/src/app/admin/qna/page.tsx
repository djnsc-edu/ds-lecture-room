import Link from "next/link";
import Nav from "../Nav";
import { requireAdmin, answerQuestion } from "../actions";
import { db, type Lecture, type Question, type Student } from "@/lib/supabase";
import { fmtClock, fmtDateTime } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function AdminQna() {
  await requireAdmin();

  const [{ data: questions }, { data: students }, { data: lectures }] = await Promise.all([
    db.from("questions").select("*").order("created_at", { ascending: false }),
    db.from("students").select("id, name"),
    db.from("lectures").select("id, lesson_no, title"),
  ]);

  const list = (questions ?? []) as Question[];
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
                  <p className="qna-a">{q.answer}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
