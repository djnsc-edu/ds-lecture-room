"use client";

import { useActionState } from "react";
import { submitQuiz, type QuizState } from "./quiz-actions";

type Q = { id: string; seq: number; body: string; choices: string[] };

const initial: QuizState = { error: "" };

/**
 * 회차 끝 확인 문제.
 * 정답은 서버에만 있고, 제출한 뒤에야 해설과 함께 내려옵니다.
 */
export default function QuizPanel({
  quizId,
  title,
  passScore,
  questions,
  previous,
}: {
  quizId: string;
  title: string;
  passScore: number;
  questions: Q[];
  previous: { score: number; passed: boolean } | null;
}) {
  const [state, formAction, pending] = useActionState(submitQuiz, initial);
  const gradedBy = new Map((state.graded ?? []).map((g) => [g.id, g]));
  const done = Boolean(state.result);

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <span className="meta">
          {questions.length}문제 · {passScore}점 이상 통과
        </span>
      </div>

      {previous && !done && (
        <p className="quiz-prev">
          지난번 점수 <b className="num">{previous.score}점</b>
          {previous.passed ? " · 통과했습니다" : " · 다시 풀어 보세요"}
        </p>
      )}

      {done && state.result && (
        <div className={state.result.ok ? "quiz-result ok" : "quiz-result no"}>
          <b className="num">{state.result.score}점</b>
          <span>
            {state.result.total}문제 중 {state.result.passed}개 정답 ·{" "}
            {state.result.ok ? "통과했습니다 😊" : `${state.result.passScore}점을 넘으면 통과입니다`}
          </span>
        </div>
      )}

      <form action={formAction}>
        <input type="hidden" name="quiz_id" value={quizId} />

        {questions.map((q, i) => {
          const g = gradedBy.get(q.id);
          return (
            <fieldset key={q.id} className="quiz-q">
              <legend>
                <span className="num">{i + 1}.</span> {q.body}
                {g && (
                  <span className={g.correct ? "qmark ok" : "qmark no"}>
                    {g.correct ? "정답" : "오답"}
                  </span>
                )}
              </legend>

              {q.choices.map((ch, idx) => {
                const isAnswer = g && g.answer === idx;
                const isPicked = g && g.picked === idx;
                const cls = !g
                  ? "choice"
                  : isAnswer
                  ? "choice is-answer"
                  : isPicked
                  ? "choice is-wrong"
                  : "choice";
                return (
                  <label key={idx} className={cls}>
                    <input
                      type="radio"
                      name={`q_${q.id}`}
                      value={idx}
                      defaultChecked={isPicked || undefined}
                      disabled={done}
                    />
                    <span>{ch}</span>
                  </label>
                );
              })}

              {g && g.explanation && <p className="quiz-exp">{g.explanation}</p>}
            </fieldset>
          );
        })}

        {state.error && <p className="err">{state.error}</p>}

        <div style={{ padding: "0 18px 18px" }}>
          {done ? (
            <button
              className="ghost-btn"
              type="button"
              onClick={() => window.location.reload()}
            >
              다시 풀기
            </button>
          ) : (
            <button className="btn" type="submit" disabled={pending}>
              {pending ? "채점 중…" : "제출하고 채점"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
