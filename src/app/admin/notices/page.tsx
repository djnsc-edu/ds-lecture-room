import Nav from "../Nav";
import { addNotice, deleteNotice } from "../actions";
import { db, type Course, type Notice } from "@/lib/supabase";
import { fmtDateTime } from "@/lib/config";
import { adminScope, courseInScope, requireAdmin } from "@/lib/teacher";

export const dynamic = "force-dynamic";

export default async function AdminNotices() {
  const admin = await requireAdmin();
  const scope = await adminScope(admin);

  const [{ data: notices }, { data: courses }] = await Promise.all([
    db.from("notices").select("*").order("created_at", { ascending: false }),
    db.from("courses").select("id, title"),
  ]);

  // 전체 공지(강좌 없음)는 원장만 보고 씁니다. 선생님은 자기 강좌 공지만.
  const list = ((notices ?? []) as Notice[]).filter((n) => courseInScope(scope, n.course_id));
  const courseList = ((courses ?? []) as Pick<Course, "id" | "title">[]).filter((c) => courseInScope(scope, c.id));
  const titleOf = new Map(courseList.map((c) => [c.id, c.title]));

  return (
    <>
      <Nav current="notices" />
      <div className="wrap stack">
        <div className="panel">
          <div className="panel-head">
            <h2>공지 쓰기</h2>
            <span className="meta">학생 화면 첫 줄과 공지 목록에 보입니다</span>
          </div>

          <form action={addNotice} className="form">
            <div className="field wide">
              <label htmlFor="title">제목</label>
              <input id="title" name="title" placeholder="이번 주 보강 안내" required />
            </div>
            <div className="field wide">
              <label htmlFor="body">내용</label>
              <textarea id="body" name="body" rows={5} required />
            </div>
            <div className="field">
              <label htmlFor="course_id">대상 강좌</label>
              <select id="course_id" name="course_id" defaultValue="" required={!admin.isOwner}>
                {admin.isOwner && <option value="">전체 공지</option>}
                {courseList.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>
            <div className="field checks">
              <label className="chk">
                <input type="checkbox" name="pinned" /> 맨 위에 고정
              </label>
            </div>
            <div className="wide">
              <button className="btn" type="submit">올리기</button>
            </div>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>올린 공지</h2>
            <span className="meta">{list.length}개</span>
          </div>

          {list.length === 0 ? (
            <p className="empty">아직 올린 공지가 없습니다.</p>
          ) : (
            list.map((n) => (
              <div key={n.id} className="admin-row">
                <div className="admin-row-head">
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div className="lesson-title">
                      {n.pinned && <span className="badge b-new">고정</span>} {n.title}
                    </div>
                    <div className="lesson-meta">
                      <span>{fmtDateTime(n.created_at)}</span>
                      {n.course_id && (
                        <>
                          <i className="dot" />
                          <span>{titleOf.get(n.course_id) ?? "삭제된 강좌"}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <form action={deleteNotice}>
                    <input type="hidden" name="id" value={n.id} />
                    <button className="ghost-btn danger" type="submit">삭제</button>
                  </form>
                </div>
                <p className="prose" style={{ padding: "8px 0 0" }}>{n.body}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
