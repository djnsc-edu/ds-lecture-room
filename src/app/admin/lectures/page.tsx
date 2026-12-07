import Nav from "../Nav";
import CoursePicker from "../CoursePicker";
import {
  addLecture,
  updateAssignments,
  updateLecture,
  addMaterial,
  deleteMaterial,
  saveQuiz,
} from "../actions";
import {
  db,
  pageAll,
  type Course,
  type Lecture,
  type Material,
  type Quiz,
  type QuizQuestion,
  type Student,
} from "@/lib/supabase";
import { fmtDate, materialHref, materialLabel, materialLinkProps } from "@/lib/config";
import { adminScope, courseInScope, lectureInScope, requireAdmin, visibleStudentIds } from "@/lib/teacher";

export const dynamic = "force-dynamic";

/** 저장된 문제를 다시 편집용 텍스트로 되돌립니다. */
function quizToText(questions: QuizQuestion[]) {
  return questions
    .sort((a, b) => a.seq - b.seq)
    .map((q) => {
      const choices = (Array.isArray(q.choices) ? q.choices : [])
        .map((c, i) => `- ${i === q.answer ? "*" : ""}${c}`)
        .join("\n");
      return [q.body, choices, q.explanation ? `> ${q.explanation}` : ""]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}

const PAGE = 40;

export default async function LecturesPage({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const admin = await requireAdmin();
  const scope = await adminScope(admin);
  const visible = await visibleStudentIds(scope);
  const { course: courseParam } = await searchParams;

  // 선생님은 자기 강좌의 회차·강좌·학생만 봅니다. 원장은 전부.
  const allCourses = (await pageAll<Course>(() => db.from("courses").select("*").order("created_at", { ascending: false })))
    .filter((c) => courseInScope(scope, c.id));
  const courseList = allCourses as Pick<Course, "id" | "title">[];
  const selectedCourse = allCourses.find((c) => c.id === courseParam) ?? null;

  const [students, allLectures] = await Promise.all([
    pageAll<Student>(() => db.from("students").select("id, name, note").eq("active", true).order("name")),
    selectedCourse
      ? pageAll<Lecture>(() => db.from("lectures").select("*").eq("course_id", selectedCourse.id).order("lesson_date", { ascending: false }))
      : scope.all
        ? pageAll<Lecture>(() => db.from("lectures").select("*").order("lesson_date", { ascending: false }))
        : scope.courseIds!.size
          ? pageAll<Lecture>(() => db.from("lectures").select("*").in("course_id", [...scope.courseIds!]).order("lesson_date", { ascending: false }))
          : Promise.resolve([] as Lecture[]),
  ]);
  const roster = students.filter((s) => !visible || visible.has(s.id));
  const scoped = allLectures.filter((l) => lectureInScope(scope, l.id));
  // 강좌를 고르면 그 강좌 전부, 아니면 최근 PAGE 개만 — 회차가 수백 개가 돼도 화면이 무거워지지 않게
  const list = selectedCourse ? scoped : scoped.slice(0, PAGE);
  const shownIds = list.map((l) => l.id);

  // 배정·자료·퀴즈는 화면에 보이는 회차 것만 읽습니다.
  const [assignRows, files, quizList] = await Promise.all([
    shownIds.length ? pageAll<{ student_id: string; lecture_id: string }>(() => db.from("assignments").select("student_id, lecture_id").in("lecture_id", shownIds)) : Promise.resolve([]),
    shownIds.length ? pageAll<Material>(() => db.from("materials").select("*").in("lecture_id", shownIds)) : Promise.resolve([] as Material[]),
    shownIds.length ? pageAll<Quiz>(() => db.from("quizzes").select("*").in("lecture_id", shownIds)) : Promise.resolve([] as Quiz[]),
  ]);
  const questionList = quizList.length
    ? await pageAll<QuizQuestion>(() => db.from("quiz_questions").select("*").in("quiz_id", quizList.map((q) => q.id)))
    : [];

  const assignedBy = new Map<string, Set<string>>();
  for (const a of assignRows) {
    if (!assignedBy.has(a.lecture_id)) assignedBy.set(a.lecture_id, new Set());
    assignedBy.get(a.lecture_id)!.add(a.student_id);
  }

  const courseTitle = new Map(courseList.map((c) => [c.id, c.title]));
  const nextNo = (scoped[0]?.lesson_no ?? 0) + 1;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <Nav current="lectures" />
      <div className="wrap stack">
        <CoursePicker base="/admin/lectures" courses={allCourses} selected={selectedCourse?.id ?? null} allLabel={`최근 ${PAGE}개`} />

        <div className="panel">
          <div className="panel-head">
            <h2>새 회차 올리기</h2>
            <span className="meta">Vimeo나 YouTube에 먼저 올린 뒤 링크를 붙여 넣으세요</span>
          </div>

          <form action={addLecture}>
            <div className="form">
              <div className="field">
                <label htmlFor="lesson_no">회차</label>
                <input id="lesson_no" name="lesson_no" type="number" min={1} defaultValue={nextNo} required />
              </div>
              <div className="field">
                <label htmlFor="lesson_date">수업일</label>
                <input id="lesson_date" name="lesson_date" type="date" defaultValue={today} required />
              </div>
              <div className="field wide">
                <label htmlFor="title">제목</label>
                <input id="title" name="title" placeholder="지수·로그함수의 그래프" required />
              </div>
              <div className="field wide">
                <label htmlFor="vimeo_id">영상 링크 (Vimeo 또는 YouTube 일부공개)</label>
                <input
                  id="vimeo_id"
                  name="vimeo_id"
                  placeholder="https://vimeo.com/123456789  또는  https://youtu.be/AbCdEfGhIjK"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="course_id">소속 강좌</label>
                <select id="course_id" name="course_id" defaultValue={selectedCourse?.id ?? ""} required={!admin.isOwner}>
                  {admin.isOwner && <option value="">강좌 없음 (개별 배정만)</option>}
                  {courseList.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="duration_min">길이 (분)</label>
                <input id="duration_min" name="duration_min" type="number" min={1} defaultValue={50} required />
                <span className="ask-hint">Vimeo 는 저장 시 자동으로 채워집니다</span>
              </div>
              <div className="field">
                <label htmlFor="thumbnail_file">썸네일 직접 올리기 (선택)</label>
                <input id="thumbnail_file" name="thumbnail_file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" />
                <span className="ask-hint">비우면 YouTube·Vimeo 썸네일을 자동으로 씁니다</span>
              </div>
              <div className="field">
                <label htmlFor="unit">단원 (선택)</label>
                <input id="unit" name="unit" placeholder="지수함수" />
              </div>
              <div className="field">
                <label htmlFor="due_date">시청 기한 (선택)</label>
                <input id="due_date" name="due_date" type="date" />
              </div>
              <div className="field checks">
                <label className="chk">
                  <input type="checkbox" name="is_preview" /> 맛보기로 공개
                </label>
              </div>
              <div className="field wide">
                <label htmlFor="summary">이번 시간 요약 (선택)</label>
                <textarea id="summary" name="summary" rows={2} placeholder="다룬 개념, 숙제 등" />
              </div>

              <div className="field wide">
                <label>따로 배정할 학생 (강좌 수강생은 자동 배정됩니다)</label>
                {roster.length === 0 ? (
                  <p style={{ fontSize: 15, color: "var(--muted)" }}>먼저 학생을 등록해 주세요.</p>
                ) : (
                  <div className="pills">
                    {roster.map((s) => (
                      <label key={s.id} className="pill">
                        <input type="checkbox" name="students" value={s.id} />
                        {s.name}
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="wide">
                <button className="btn" type="submit">등록</button>
              </div>
            </div>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>{selectedCourse ? `${selectedCourse.title} 회차` : "최근 올린 영상"}</h2>
            <span className="meta">{list.length}개{!selectedCourse && scoped.length > PAGE ? ` (전체 ${scoped.length}개 · 강좌를 고르면 전부 보입니다)` : ""}</span>
          </div>

          {list.length === 0 ? (
            <p className="empty">아직 올린 영상이 없습니다.</p>
          ) : (
            list.map((l) => {
              const set = assignedBy.get(l.id) ?? new Set<string>();
              const lFiles = files.filter((f) => f.lecture_id === l.id);
              const quiz = quizList.find((q) => q.lecture_id === l.id) ?? null;
              const qs = quiz ? questionList.filter((q) => q.quiz_id === quiz.id) : [];

              return (
                <div key={l.id} className="admin-row">
                  <div className="admin-row-head">
                    <span className="lesson-no num" style={{ minWidth: 44 }}>{l.lesson_no}</span>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div className="lesson-title">{l.title}</div>
                      <div className="lesson-meta">
                        <span>{fmtDate(l.lesson_date)}</span>
                        <i className="dot" />
                        <span className="num">{Math.round(l.duration_sec / 60)}분</span>
                        <i className="dot" />
                        <span className="num">
                          {l.source === "youtube" ? "youtube" : "vimeo"}/{l.vimeo_id}
                        </span>
                        {l.course_id && (
                          <>
                            <i className="dot" />
                            <span>{courseTitle.get(l.course_id) ?? "삭제된 강좌"}</span>
                          </>
                        )}
                      </div>
                    </div>
                    {l.is_preview && <span className="badge b-new">맛보기</span>}
                    {l.source === "youtube" && <span className="badge b-mid">YouTube</span>}
                    {qs.length > 0 && <span className="badge b-mid num">퀴즈 {qs.length}</span>}
                    <span className="badge b-done">{set.size}명 배정</span>
                  </div>

                  <details>
                    <summary>배정 학생 바꾸기</summary>
                    <form action={updateAssignments} style={{ marginTop: 10 }}>
                      <input type="hidden" name="lecture_id" value={l.id} />
                      <div className="pills" style={{ marginBottom: 10 }}>
                        {roster.map((s) => (
                          <label key={s.id} className="pill">
                            <input
                              type="checkbox"
                              name="students"
                              value={s.id}
                              defaultChecked={set.has(s.id)}
                            />
                            {s.name}
                          </label>
                        ))}
                      </div>
                      <button className="btn" type="submit">저장</button>
                    </form>
                  </details>

                  <details>
                    <summary>영상 링크·정보 고치기</summary>
                    <form action={updateLecture}>
                      <input type="hidden" name="lecture_id" value={l.id} />
                      <div className="form" style={{ padding: "12px 0 0" }}>
                        <div className="field">
                          <label>회차</label>
                          <input name="lesson_no" type="number" min={1} defaultValue={l.lesson_no} />
                        </div>
                        <div className="field">
                          <label>수업일</label>
                          <input name="lesson_date" type="date" defaultValue={l.lesson_date} />
                        </div>
                        <div className="field wide">
                          <label>제목</label>
                          <input name="title" defaultValue={l.title} />
                        </div>
                        <div className="field wide">
                          <label>
                            새 영상 링크 — 비워두면 지금 영상({l.source === "youtube" ? "YouTube" : "Vimeo"})을
                            그대로 씁니다
                          </label>
                          <input name="vimeo_id" placeholder="https://vimeo.com/123456789" />
                        </div>
                        <div className="field">
                          <label>소속 강좌</label>
                          <select name="course_id" defaultValue={l.course_id ?? "none"}>
                            {admin.isOwner && <option value="none">강좌 없음</option>}
                            {courseList.map((c) => (
                              <option key={c.id} value={c.id}>{c.title}</option>
                            ))}
                          </select>
                        </div>
                        <div className="field">
                          <label>길이 (분)</label>
                          <input
                            name="duration_min"
                            type="number"
                            min={1}
                            defaultValue={Math.round(l.duration_sec / 60)}
                          />
                        </div>
                        <div className="field">
                          <label>썸네일 바꾸기 (선택)</label>
                          <input name="thumbnail_file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" />
                          <span className="ask-hint">{l.thumbnail_url ? "지금 썸네일 있음" : "자동 썸네일 사용 중"}</span>
                        </div>
                        <div className="field">
                          <label>단원</label>
                          <input name="unit" defaultValue={l.unit ?? ""} placeholder="지수함수" />
                        </div>
                        <div className="field checks">
                          <label className="chk">
                            <input type="checkbox" name="is_preview" defaultChecked={l.is_preview} /> 맛보기
                          </label>
                        </div>
                        <div className="field wide">
                          <label>이번 시간 요약</label>
                          <textarea name="summary" rows={2} defaultValue={l.summary ?? ""} />
                        </div>
                        <div className="wide">
                          <button className="btn" type="submit">저장</button>
                        </div>
                      </div>
                    </form>
                  </details>

                  <details>
                    <summary>수업 자료 ({lFiles.length})</summary>
                    <div style={{ paddingTop: 10 }}>
                      {lFiles.map((f) => (
                        <div key={f.id} className="file-row">
                          <a href={materialHref(f)} {...materialLinkProps(f)} className="btn-link">
                            <span className="tiny" style={{ marginRight: 6 }}>{materialLabel(f)}</span>
                            {f.title}
                          </a>
                          <form action={deleteMaterial}>
                            <input type="hidden" name="id" value={f.id} />
                            <button className="ghost-btn" type="submit">삭제</button>
                          </form>
                        </div>
                      ))}
                      <form action={addMaterial} className="inline-form upload">
                        <input type="hidden" name="lecture_id" value={l.id} />
                        <input name="title" placeholder="자료 이름 (비우면 파일 이름)" />
                        <input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.hwp,.hwpx,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip" />
                        <input name="url" placeholder="또는 https://… 링크" />
                        <button className="ghost-btn" type="submit">추가</button>
                      </form>
                      <p className="tiny upload-hint">파일을 고르거나 링크를 붙여 넣으세요. 파일은 20MB 까지, PDF·이미지·한글·오피스·zip.</p>
                    </div>
                  </details>

                  <details>
                    <summary>확인 문제 ({qs.length})</summary>
                    <form action={saveQuiz}>
                      <input type="hidden" name="lecture_id" value={l.id} />
                      <div className="form" style={{ padding: "12px 0 0" }}>
                        <div className="field">
                          <label>문제 묶음 이름</label>
                          <input name="quiz_title" defaultValue={quiz?.title ?? "확인 문제"} />
                        </div>
                        <div className="field">
                          <label>통과 점수 (%)</label>
                          <input
                            name="pass_score"
                            type="number"
                            min={0}
                            max={100}
                            defaultValue={quiz?.pass_score ?? 60}
                          />
                        </div>
                        <div className="field wide">
                          <label>
                            문제 — 빈 줄로 문제를 나누고, <code>-</code> 로 보기,
                            정답 보기 앞에 <code>*</code>, <code>&gt;</code> 로 해설을 씁니다
                          </label>
                          <textarea
                            name="text"
                            rows={10}
                            className="mono"
                            defaultValue={quizToText(qs)}
                            placeholder={`a의 0제곱은?\n- 0\n- *1\n- a\n> 0이 아닌 모든 수의 0제곱은 1입니다.`}
                          />
                        </div>
                        <div className="wide">
                          <button className="btn" type="submit">문제 저장</button>
                          <span className="hint" style={{ display: "inline", marginLeft: 10 }}>
                            내용을 모두 지우고 저장하면 퀴즈가 없어집니다.
                          </span>
                        </div>
                      </div>
                    </form>
                  </details>
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
