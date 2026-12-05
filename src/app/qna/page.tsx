import Link from "next/link";
import SiteHeader from "../SiteHeader";
import { askQuestion, deleteQuestion } from "../lecture/[id]/qna-actions";
import { requireStudent } from "@/lib/student";
import { db, type Lecture, type Question, type Teacher } from "@/lib/supabase";
import { fmtClock, fmtDateTime } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "질문" };

export default async function QnaPage() {
  const me = await requireStudent("/qna");

  const { data } = await db
    .from("questions")
    .select("*")
    .eq("student_id", me.id)
    .order("created_at", { ascending: false });

  const list = (data ?? []) as Question[];
  const lectureIds = [...new Set(list.map((q) => q.lecture_id).filter(Boolean))] as string[];

  const { data: lectureRows } = lectureIds.length
    ? await db.from("lectures").select("id, lesson_no, title").in("id", lectureIds)
    : { data: [] };
  const titleOf = new Map(
    ((lectureRows ?? []) as Lecture[]).map((l) => [l.id, `${l.lesson_no}회차 · ${l.title}`])
  );

  const teacherIds = [...new Set(list.map((q) => q.answered_by).filter(Boolean))] as string[];
  const { data: teacherRows } = teacherIds.length
    ? await db.from("teachers").select("id, name").in("id", teacherIds)
    : { data: [] };
  const teacherName = new Map(((teacherRows ?? []) as Pick<Teacher, "id" | "name">[]).map((t) => [t.id, t.name]));

  const waiting = list.filter((q) => !q.answer).length;

  return (
    <>
      <SiteHeader student={me} current="qna" />

      <div className="wrap stack narrow">
        <div className="page-head">
          <h1>질문</h1>
          <p>
            {list.length === 0
              ? "궁금한 점을 남기면 선생님이 답해 드립니다."
              : `${list.length}개 중 ${waiting}개 답변 대기 중입니다.`}
          </p>
        </div>

        <div className="panel">
          <div className="panel-head"><h2>새 질문</h2></div>
          <form action={askQuestion} className="ask-form">
            <input type="hidden" name="lecture_id" value="" />
            <textarea
              name="body"
              rows={3}
              placeholder="회차와 상관없는 일반적인 질문도 괜찮습니다."
              required
            />
            <div className="ask-opts">
              <label className="check">
                <input type="checkbox" name="is_private" />
                선생님만 보기
              </label>
              <button className="btn" type="submit">질문 남기기</button>
            </div>
          </form>
          <p className="ask-note">
            회차 화면에서 남긴 질문은 같은 회차를 보는 학생들에게 이름을 가린 채 함께 보입니다.
            여기서 남기는 일반 질문은 선생님만 봅니다.
          </p>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>내 질문</h2>
            <span className="meta">{list.length}개</span>
          </div>

          {list.length === 0 ? (
            <p className="empty">아직 남긴 질문이 없습니다.</p>
          ) : (
            <div className="qna-list">
              {list.map((q) => (
                <div key={q.id} className="qna-item">
                  {q.lecture_id && titleOf.get(q.lecture_id) && (
                    <Link href={`/lecture/${q.lecture_id}`} className="qna-src">
                      {titleOf.get(q.lecture_id)}
                    </Link>
                  )}
                  <p className="qna-q">{q.body}</p>
                  <div className="qna-head" style={{ marginTop: 6, marginBottom: 0 }}>
                    {q.at_sec != null && <span className="qna-at num">▶ {fmtClock(q.at_sec)}</span>}
                    {q.is_private && <span className="qna-lock">🔒 선생님만</span>}
                    <span className="qna-when">{fmtDateTime(q.created_at)}</span>
                    {!q.answer && (
                      <form action={deleteQuestion} className="qna-del-form">
                        <input type="hidden" name="id" value={q.id} />
                        <button type="submit" className="qna-del">삭제</button>
                      </form>
                    )}
                  </div>
                  {q.answer ? (
                    <p className="qna-a">
                      <b className="qna-a-who">
                        {q.answered_by && teacherName.get(q.answered_by)
                          ? `${teacherName.get(q.answered_by)} 선생님`
                          : "선생님"}
                      </b>
                      {q.answer}
                    </p>
                  ) : (
                    <span className="badge b-mid" style={{ display: "inline-block", marginTop: 8 }}>답변 준비 중</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
