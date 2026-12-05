import AskForm from "./AskForm";
import SeekChip from "./SeekChip";
import { deleteQuestion } from "./qna-actions";
import { fmtDateTime } from "@/lib/config";
import type { Question } from "@/lib/supabase";

/** 화면에 그릴 질문 한 줄. author 는 이미 가린 이름("김*현")이고, 본인 글은 mine 으로 표시합니다. */
export type QnaItem = Question & { author: string; mine: boolean; answerer: string | null };

/**
 * 회차별 질문판 — 같은 회차를 보는 학생들의 질문과 선생님 답변이 댓글처럼 함께 보입니다.
 * 어떤 질문을 보여 줄지는 page.tsx 가 결정합니다(다른 학생의 '선생님만 보기' 질문은 이미 걸러져 옵니다).
 */
export default function AskBox({ lectureId, items }: { lectureId: string; items: QnaItem[] }) {
  const sorted = [...items].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const answered = sorted.filter((q) => q.answer).length;

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>질문</h2>
        <span className="meta">
          {sorted.length === 0 ? "첫 질문을 남겨 보세요" : `${sorted.length}개 · 답변 ${answered}개`}
        </span>
      </div>

      <AskForm lectureId={lectureId} />
      <p className="ask-note">
        질문과 선생님 답변은 이 회차를 보는 학생들에게 함께 보입니다. 이름은 가려서 표시돼요.
        나만 보고 싶으면 <b>선생님만 보기</b>를 켜 주세요.
      </p>

      {sorted.length > 0 && (
        <div className="qna-list">
          {sorted.map((q) => (
            <div key={q.id} className={`qna-item${q.mine ? " mine" : ""}`}>
              <div className="qna-head">
                <b className="qna-who">{q.mine ? "나" : q.author}</b>
                {q.at_sec != null && <SeekChip sec={q.at_sec} />}
                {q.is_private && <span className="qna-lock">🔒 선생님만</span>}
                <span className="qna-when">{fmtDateTime(q.created_at)}</span>
                {q.mine && !q.answer && (
                  <form action={deleteQuestion} className="qna-del-form">
                    <input type="hidden" name="id" value={q.id} />
                    <button type="submit" className="qna-del">삭제</button>
                  </form>
                )}
              </div>
              <p className="qna-q">{q.body}</p>
              {q.answer ? (
                <p className="qna-a">
                  <b className="qna-a-who">{q.answerer ? `${q.answerer} 선생님` : "선생님"}</b>
                  {q.answer}
                </p>
              ) : (
                <span className="badge b-mid">답변 준비 중</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
