import Link from "next/link";
import SiteHeader from "../SiteHeader";
import { requireStudent } from "@/lib/student";
import { db, type Post, type Student } from "@/lib/supabase";
import { fmtDateTime, maskName } from "@/lib/config";
import { createPost } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "커뮤니티" };

export default async function CommunityPage() {
  const me = await requireStudent("/community");

  const { data } = await db.from("posts").select("*").order("created_at", { ascending: false });
  // 고정 글을 먼저, 그 안에서는 최신순(위 정렬 유지 — sort 는 안정 정렬)
  const posts = ((data ?? []) as Post[]).sort((a, b) => Number(b.pinned) - Number(a.pinned));

  // 글쓴이 이름 (두 번 질의해서 코드에서 합침 — PostgREST 임베드 안 씀)
  const authorIds = [...new Set(posts.map((p) => p.student_id))];
  const { data: authorRows } = authorIds.length
    ? await db.from("students").select("id, name").in("id", authorIds)
    : { data: [] };
  const nameOf = new Map(((authorRows ?? []) as Pick<Student, "id" | "name">[]).map((s) => [s.id, s.name]));

  // 댓글 수
  const postIds = posts.map((p) => p.id);
  const { data: commentRows } = postIds.length
    ? await db.from("post_comments").select("post_id").in("post_id", postIds)
    : { data: [] };
  const commentCount = new Map<string, number>();
  for (const c of (commentRows ?? []) as { post_id: string }[]) {
    commentCount.set(c.post_id, (commentCount.get(c.post_id) ?? 0) + 1);
  }

  return (
    <>
      <SiteHeader student={me} current="community" />

      <div className="wrap stack narrow">
        <div className="page-head">
          <h1>커뮤니티</h1>
          <p>수강생끼리 질문하고 정보를 나누는 자유게시판입니다. 서로 존중해 주세요.</p>
        </div>

        <div className="panel">
          <div className="panel-head"><h2>새 글</h2></div>
          <form action={createPost} className="ask-form">
            <input name="title" placeholder="제목" maxLength={120} required />
            <textarea name="body" rows={4} placeholder="내용을 입력하세요." maxLength={4000} required />
            <div className="ask-opts">
              <span className="ask-note" style={{ margin: 0 }}>
                글쓴이 이름은 다른 학생에게 가려서 보입니다 (예: 김*현).
              </span>
              <button className="btn" type="submit">글 올리기</button>
            </div>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>전체 글</h2>
            <span className="meta">{posts.length}개</span>
          </div>

          {posts.length === 0 ? (
            <p className="empty">아직 글이 없습니다. 첫 글을 남겨 보세요.</p>
          ) : (
            <div className="qna-list">
              {posts.map((p) => {
                const mine = p.student_id === me.id;
                const cnt = commentCount.get(p.id) ?? 0;
                return (
                  <Link key={p.id} href={`/community/${p.id}`} className="qna-item" style={{ display: "block" }}>
                    <p className="qna-q" style={{ fontWeight: 600 }}>
                      {p.pinned && <span className="badge b-new" style={{ marginRight: 6 }}>고정</span>}
                      {p.title}
                    </p>
                    <div className="qna-head" style={{ marginTop: 6, marginBottom: 0 }}>
                      <span>{mine ? "나" : maskName(nameOf.get(p.student_id) ?? "")}</span>
                      <span className="qna-when">{fmtDateTime(p.created_at)}</span>
                      {cnt > 0 && <span className="qna-at">💬 {cnt}</span>}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
