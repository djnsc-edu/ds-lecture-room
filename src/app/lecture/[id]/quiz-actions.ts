"use server";

import { db, type Quiz, type QuizQuestion } from "@/lib/supabase";
import { currentStudent } from "@/lib/student";
import { checkAccess } from "@/lib/access";

export type GradedQuestion = {
  id: string;
  correct: boolean;
  answer: number;
  picked: number;
  explanation: string | null;
};

export type QuizState = {
  error: string;
  result?: { score: number; passed: number; total: number; passScore: number; ok: boolean };
  graded?: GradedQuestion[];
};

/**
 * 채점은 전부 서버에서 합니다.
 * 정답(quiz_questions.answer)은 화면으로 내려보내지 않습니다 — 제출한 뒤에만 알려 줍니다.
 */
export async function submitQuiz(_prev: QuizState, formData: FormData): Promise<QuizState> {
  const me = await currentStudent();
  if (!me) return { error: "로그인이 풀렸습니다. 다시 들어와 주세요." };

  const quizId = String(formData.get("quiz_id") ?? "");
  if (!quizId) return { error: "잘못된 요청입니다." };

  const { data: quizRow } = await db.from("quizzes").select("*").eq("id", quizId).maybeSingle();
  if (!quizRow) return { error: "문제를 찾을 수 없습니다." };
  const quiz = quizRow as Quiz;

  // 볼 수 없는 강의의 문제는 풀 수도 없습니다.
  const { data: lecture } = await db
    .from("lectures")
    .select("id, course_id, is_preview")
    .eq("id", quiz.lecture_id)
    .maybeSingle();
  if (!lecture) return { error: "강의를 찾을 수 없습니다." };

  const access = await checkAccess(me.id, lecture);
  if (!access.ok) return { error: "이 강의를 수강 중이 아닙니다." };

  const { data: qs } = await db
    .from("quiz_questions")
    .select("*")
    .eq("quiz_id", quizId)
    .order("seq");
  const questions = (qs ?? []) as QuizQuestion[];
  if (!questions.length) return { error: "출제된 문제가 없습니다." };

  const graded: GradedQuestion[] = questions.map((q) => {
    const raw = formData.get(`q_${q.id}`);
    const picked = raw == null ? -1 : Number(raw);
    return {
      id: q.id,
      picked,
      answer: q.answer,
      correct: picked === q.answer,
      explanation: q.explanation,
    };
  });

  const right = graded.filter((g) => g.correct).length;
  const score = Math.round((right / questions.length) * 100);
  const ok = score >= quiz.pass_score;

  await db.from("quiz_attempts").insert({
    quiz_id: quizId,
    student_id: me.id,
    answers: graded.map((g) => g.picked),
    score,
    passed: ok,
    submitted_at: new Date().toISOString(),
  });

  return {
    error: "",
    result: { score, passed: right, total: questions.length, passScore: quiz.pass_score, ok },
    graded,
  };
}
