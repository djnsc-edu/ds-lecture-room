import { NextResponse } from "next/server";
import { db, pageAll, type Course, type Exam, type ExamScore, type Lecture, type Session, type Student, type Task, type TaskSubmission } from "@/lib/supabase";
import { adminScope, courseInScope, currentAdmin, visibleStudentIds } from "@/lib/teacher";
import { ATTENDANCE_LABEL, courseRoster } from "@/lib/lms";
import { percentOf } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * CSV 내보내기 (관리자만, 자기 범위만).
 *   /api/export?type=progress&course=…    학생 × 회차 시청률
 *   /api/export?type=attendance&course=…  학생 × 수업 출석
 *   /api/export?type=scores&course=…      학생 × 시험·과제 점수
 *   /api/export?type=students             학생 명단(코드 포함)
 * 엑셀에서 바로 열리게 UTF-8 BOM 을 붙입니다.
 */
export async function GET(req: Request) {
  const admin = await currentAdmin();
  if (!admin) return new NextResponse("관리자만 내려받을 수 있습니다.", { status: 403 });
  const scope = await adminScope(admin);

  const url = new URL(req.url);
  const type = url.searchParams.get("type") ?? "";
  const courseId = url.searchParams.get("course");

  let rows: string[][] = [];
  let name = "export";

  if (type === "students") {
    const visible = await visibleStudentIds(scope);
    const students = (await pageAll<Student>(() => db.from("students").select("*").order("name"))).filter((s) => !visible || visible.has(s.id));
    rows = [["이름", "연락처", "학부모 연락처", "메모", "수강 코드", "상태"], ...students.map((s) => [s.name, s.phone ?? "", s.parent_phone ?? "", s.note ?? "", s.access_code, s.active ? "수강 중" : "종료"])];
    name = "students";
  } else {
    if (!courseId || !courseInScope(scope, courseId)) return new NextResponse("강좌를 지정해 주세요.", { status: 400 });
    const { data: c } = await db.from("courses").select("*").eq("id", courseId).maybeSingle();
    const course = c as Course | null;
    if (!course) return new NextResponse("없는 강좌입니다.", { status: 404 });
    const roster = await courseRoster(courseId);
    const ids = roster.map((s) => s.id);
    name = `${course.code ?? course.slug}-${type}`;

    if (type === "progress") {
      const lectures = await pageAll<Lecture>(() => db.from("lectures").select("*").eq("course_id", courseId).order("lesson_no"));
      const prog = lectures.length && ids.length
        ? await pageAll<{ student_id: string; lecture_id: string; watched_sec: number }>(() => db.from("progress").select("student_id, lecture_id, watched_sec").in("lecture_id", lectures.map((l) => l.id)).in("student_id", ids))
        : [];
      const w = new Map(prog.map((p) => [`${p.student_id}:${p.lecture_id}`, p.watched_sec]));
      rows = [["학생", ...lectures.map((l) => `${l.lesson_no}회차 ${l.title}`)], ...roster.map((s) => [s.name, ...lectures.map((l) => `${percentOf(w.get(`${s.id}:${l.id}`) ?? 0, l.duration_sec)}%`)])];
    } else if (type === "attendance") {
      const sessions = await pageAll<Session>(() => db.from("sessions").select("*").eq("course_id", courseId).order("session_date"));
      const att = sessions.length && ids.length
        ? await pageAll<{ session_id: string; student_id: string; status: keyof typeof ATTENDANCE_LABEL }>(() => db.from("attendance").select("session_id, student_id, status").in("session_id", sessions.map((s) => s.id)))
        : [];
      const a = new Map(att.map((x) => [`${x.student_id}:${x.session_id}`, x.status]));
      rows = [["학생", ...sessions.map((s) => `${s.session_no}회 ${s.session_date}`)], ...roster.map((s) => [s.name, ...sessions.map((ss) => { const st = a.get(`${s.id}:${ss.id}`); return st ? ATTENDANCE_LABEL[st] : ""; })])];
    } else if (type === "scores") {
      const [exams, tasks] = await Promise.all([
        pageAll<Exam>(() => db.from("exams").select("*").eq("course_id", courseId).order("exam_date")),
        pageAll<Task>(() => db.from("tasks").select("*").eq("course_id", courseId).order("created_at")),
      ]);
      const [scores, subs] = await Promise.all([
        exams.length ? pageAll<ExamScore>(() => db.from("exam_scores").select("*").in("exam_id", exams.map((e) => e.id))) : Promise.resolve([] as ExamScore[]),
        tasks.length ? pageAll<TaskSubmission>(() => db.from("task_submissions").select("*").in("task_id", tasks.map((t) => t.id))) : Promise.resolve([] as TaskSubmission[]),
      ]);
      const sc = new Map(scores.map((s) => [`${s.student_id}:${s.exam_id}`, s.score]));
      const sb = new Map(subs.map((s) => [`${s.student_id}:${s.task_id}`, s]));
      rows = [
        ["학생", ...exams.map((e) => `[시험] ${e.title} (/${e.max_score})`), ...tasks.map((t) => `[과제] ${t.title} (/${t.max_score})`)],
        ...roster.map((s) => [
          s.name,
          ...exams.map((e) => { const v = sc.get(`${s.id}:${e.id}`); return v == null ? "" : String(v); }),
          ...tasks.map((t) => { const v = sb.get(`${s.id}:${t.id}`); return !v ? "미제출" : v.graded_at ? String(v.score) : "채점 전"; }),
        ]),
      ];
    } else {
      return new NextResponse("type 은 progress · attendance · scores · students 중 하나입니다.", { status: 400 });
    }
  }

  const csv = "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}.csv`,
      "Cache-Control": "private, no-store",
    },
  });
}

function cell(v: string) {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
