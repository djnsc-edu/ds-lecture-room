import SiteHeader from "../SiteHeader";
import { currentStudent } from "@/lib/student";
import { db, type Notice } from "@/lib/supabase";
import { fmtDateTime } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "공지" };

export default async function NoticesPage() {
  const me = await currentStudent();

  const { data } = await db
    .from("notices")
    .select("*")
    .order("created_at", { ascending: false });

  const all = (data ?? []) as Notice[];
  const list = [...all].sort((a, b) => Number(b.pinned) - Number(a.pinned));

  return (
    <>
      <SiteHeader student={me} current="notices" />

      <div className="wrap stack narrow">
        <div className="page-head">
          <h1>공지</h1>
          <p>수업 일정과 강의실 안내를 올립니다.</p>
        </div>

        <div className="panel">
          {list.length === 0 ? (
            <p className="empty">아직 올라온 공지가 없습니다.</p>
          ) : (
            list.map((n) => (
              <article key={n.id} className="notice">
                <h2>
                  {n.pinned && <span className="badge b-new">고정</span>}
                  {n.title}
                </h2>
                <p className="prose">{n.body}</p>
                <span className="qna-when">{fmtDateTime(n.created_at)}</span>
              </article>
            ))
          )}
        </div>
      </div>
    </>
  );
}
