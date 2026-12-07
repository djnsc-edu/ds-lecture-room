import Link from "next/link";
import { notFound } from "next/navigation";
import SiteHeader from "../../SiteHeader";
import { requireStudent } from "@/lib/student";
import { db, type Post, type PostComment, type Student } from "@/lib/supabase";
import { fmtDateTime, maskName } from "@/lib/config";
import { addComment, deletePost, deleteComment } from "../actions";

export const dynamic = "force-dynamic";

export default async function PostDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireStudent(`/community/${id}`);

  const { data: postRow } = await db.from("posts").select("*").eq("id", id).maybeSingle();
  if (!postRow) notFound();
  const post = postRow as Post;

  const { data: commentData } = await db
    .from("post_comments")
    .select("*")
    .eq("post_id", id)
    .order("created_at", { ascending: true });
  const comments = (commentData ?? []) as PostComment[];

  // 글쓴이·댓글 작성자 이름
  const ids = [...new Set([post.student_id, ...comments.map((c) => c.student_id)])];
  const { data: authorRows } = await db.from("students").select("id, name").in("id", ids);
  const nameOf = new Map(((authorRows ?? []) as Pick<Student, "id" | "name">[]).map((s) => [s.id, s.name]));
  const show = (sid: string) => (sid === me.id ? "나" : maskName(nameOf.get(sid) ?? ""));

  return (
    <>
      <SiteHeader student={me} current="community" />

      <div className="wrap stack narrow">
        <Link href="/community" className="back">← 커뮤니티</Link>

        <div className="panel">
          <div className="panel-head">
            <h2 style={{ margin: 0 }}>
              {post.pinned && <span className="badge b-new" style={{ marginRight: 6 }}>고정</span>}
              {post.title}
            </h2>
          </div>
          <div style={{ padding: "0 16px" }}>
            <div className="qna-head">
              <span>{show(post.student_id)}</span>
              <span className="qna-when">{fmtDateTime(post.created_at)}</span>
            </div>
            <p className="prose" style={{ whiteSpace: "pre-wrap" }}>{post.body}</p>
            {post.student_id === me.id && (
              <form action={deletePost} style={{ paddingBottom: 12 }}>
                <input type="hidden" name="id" value={post.id} />
                <button type="submit" className="qna-del">글 삭제</button>
              </form>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>댓글</h2>
            <span className="meta">{comments.length}개</span>
          </div>

          {comments.length === 0 ? (
            <p className="empty">첫 댓글을 남겨 보세요.</p>
          ) : (
            <div className="qna-list">
              {comments.map((c) => (
                <div key={c.id} className="qna-item">
                  <p className="qna-q">{c.body}</p>
                  <div className="qna-head" style={{ marginTop: 6, marginBottom: 0 }}>
                    <span>{show(c.student_id)}</span>
                    <span className="qna-when">{fmtDateTime(c.created_at)}</span>
                    {c.student_id === me.id && (
                      <form action={deleteComment} className="qna-del-form">
                        <input type="hidden" name="id" value={c.id} />
                        <button type="submit" className="qna-del">삭제</button>
                      </form>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <form action={addComment} className="ask-form" style={{ padding: "12px 16px 16px" }}>
            <input type="hidden" name="post_id" value={post.id} />
            <textarea name="body" rows={2} placeholder="댓글을 입력하세요." maxLength={2000} required />
            <div className="ask-opts">
              <button className="btn" type="submit">댓글 남기기</button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
