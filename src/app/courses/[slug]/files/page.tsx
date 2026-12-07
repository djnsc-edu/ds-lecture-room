import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import SiteHeader from "../../../SiteHeader";
import { currentStudent } from "@/lib/student";
import { getSession } from "@/lib/session";
import { db, type Course, type Lecture, type Material } from "@/lib/supabase";
import { fmtDate, materialHref, materialLabel, materialAction, materialLinkProps } from "@/lib/config";

export const dynamic = "force-dynamic";

/** 구역 이름 표시 순서. 여기 없는 이름은 뒤에 가나다순으로 붙습니다. */
const SECTION_ORDER = ["강의 노트", "과제", "시험 대비", "일반 자료"];
const DEFAULT_SECTION = "일반 자료"; // 페이지 파일은 Next 가 정한 것 외에는 export 하지 않습니다

/**
 * 강좌 자료실 — 피아자(Piazza) Resources 탭을 본뜬 구조입니다.
 *   위: 강좌 공통 자료를 구역(강의 노트·과제·시험 대비…)별로
 *   아래: 회차마다 붙은 자료를 회차 순서대로
 * 여기서는 "무엇이 있는지"만 보여 주고, 실제로 열 수 있는지는 api/files/[id] 가 다시 확인합니다.
 */
export default async function CourseFiles({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await params;
  const slug = safeDecode(rawSlug);

  const me = await currentStudent();
  const session = await getSession();
  const isAdmin = session?.role === "admin";
  if (!me && !isAdmin) redirect(`/login?next=${encodeURIComponent(`/courses/${slug}/files`)}`);

  const { data: course } = await db.from("courses").select("*").eq("slug", slug).maybeSingle();
  if (!course) notFound();
  const c = course as Course;

  const [{ data: lectures }, enrollRes, assignRes] = await Promise.all([
    db.from("lectures").select("*").eq("course_id", c.id).order("lesson_no"),
    me
      ? db.from("enrollments").select("status, expires_at").eq("student_id", me.id).eq("course_id", c.id).maybeSingle()
      : Promise.resolve({ data: null }),
    me
      ? db.from("assignments").select("lecture_id").eq("student_id", me.id)
      : Promise.resolve({ data: [] }),
  ]);
  // 자료는 강좌 공통 + 회차별로 두 번 질의해 코드에서 합칩니다 (임베드·or 문법은 로컬 폴백이 못 흉내 냅니다).
  const list = (lectures ?? []) as Lecture[];
  const lectureIds = list.map((l) => l.id);
  const [{ data: courseFiles }, { data: lectureFiles }] = await Promise.all([
    db.from("materials").select("*").eq("course_id", c.id),
    lectureIds.length
      ? db.from("materials").select("*").in("lecture_id", lectureIds)
      : Promise.resolve({ data: [] }),
  ]);

  const enrollment = (enrollRes?.data ?? null) as { status: string; expires_at: string | null } | null;
  const active =
    isAdmin ||
    (enrollment?.status === "active" &&
      (!enrollment.expires_at || new Date(enrollment.expires_at).getTime() > Date.now()));
  const assigned = new Set(((assignRes?.data ?? []) as { lecture_id: string }[]).map((a) => a.lecture_id));
  const canOpenLecture = (l: Lecture) => active || assigned.has(l.id) || l.is_preview;

  // 강좌 공통 자료 → 구역별 --------------------------------------------
  const common = ((courseFiles ?? []) as Material[]).sort(byNewest);
  const sections = new Map<string, Material[]>();
  for (const m of common) {
    const key = (m.section ?? "").trim() || DEFAULT_SECTION;
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key)!.push(m);
  }
  const sectionNames = [...sections.keys()].sort((a, b) => {
    const ia = SECTION_ORDER.indexOf(a), ib = SECTION_ORDER.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.localeCompare(b, "ko");
  });

  // 회차 자료 ------------------------------------------------------------
  const perLecture = ((lectureFiles ?? []) as Material[]).sort(byNewest);
  const lecturesWithFiles = list
    .map((l) => ({ lecture: l, files: perLecture.filter((m) => m.lecture_id === l.id) }))
    .filter((x) => x.files.length > 0);

  const total = common.length + perLecture.length;

  return (
    <>
      <SiteHeader student={me} current="courses" />

      <div className="wrap stack">
        <Link href={`/courses/${c.slug}`} className="back">← {c.title}</Link>

        <div className="course">
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="card-tags" style={{ marginBottom: 8 }}>
              {c.subject && <span className="tag on-board">{c.subject}</span>}
              {c.grade && <span className="tag on-board">{c.grade}</span>}
            </div>
            <h1>자료실</h1>
            <p className="when">{c.title}</p>
          </div>
          <div className="course-stat">
            <div className="big num">{total}</div>
            <div className="lbl">개 자료</div>
          </div>
        </div>

        {!active && !isAdmin && (
          <p className="ask-note" style={{ padding: "0 4px" }}>
            수강 중이 아니라 강좌 공통 자료는 잠겨 있습니다. 배정받은 회차의 자료는 열 수 있습니다.
          </p>
        )}

        {total === 0 ? (
          <div className="panel"><p className="empty">아직 올라온 자료가 없습니다.</p></div>
        ) : (
          <>
            {sectionNames.map((name) => (
              <div key={name} className="panel">
                <div className="panel-head">
                  <h2>{name}</h2>
                  <span className="meta">{sections.get(name)!.length}개</span>
                </div>
                <div className="files">
                  {sections.get(name)!.map((m) => (
                    <FileRow key={m.id} m={m} open={active} />
                  ))}
                </div>
              </div>
            ))}

            {lecturesWithFiles.length > 0 && (
              <div className="panel">
                <div className="panel-head">
                  <h2>회차별 자료</h2>
                  <span className="meta">{perLecture.length}개</span>
                </div>
                {lecturesWithFiles.map(({ lecture, files }) => (
                  <div key={lecture.id} className="files-group">
                    <div className="files-group-head">
                      <span className="lesson-no num">{lecture.lesson_no}</span>
                      {canOpenLecture(lecture) ? (
                        <Link href={`/lecture/${lecture.id}`} className="btn-link">{lecture.title}</Link>
                      ) : (
                        <span>{lecture.title}</span>
                      )}
                      <span className="tiny">{fmtDate(lecture.lesson_date)}</span>
                    </div>
                    <div className="files">
                      {files.map((m) => (
                        <FileRow key={m.id} m={m} open={canOpenLecture(lecture)} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

function FileRow({ m, open }: { m: Material; open: boolean }) {
  const inner = (
    <>
      <span className="file-title">{m.title}</span>
      <span className="file-meta">
        <span>{materialLabel(m)}</span>
        {m.created_at && (<><i className="dot" /><span>{fmtDate(m.created_at)}</span></>)}
      </span>
      <span className="file-act">{open ? materialAction(m) : "🔒"}</span>
    </>
  );
  return open ? (
    <a className="file" href={materialHref(m)} {...materialLinkProps(m)}>{inner}</a>
  ) : (
    <div className="file locked">{inner}</div>
  );
}

function byNewest(a: Material, b: Material) {
  return (a.created_at ?? "") < (b.created_at ?? "") ? 1 : -1;
}

function safeDecode(v: string) {
  try { return decodeURIComponent(v); } catch { return v; }
}
