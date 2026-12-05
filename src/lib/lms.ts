import {
  db,
  pageAll,
  type Attendance,
  type AttendanceStatus,
  type Course,
  type Exam,
  type ExamScore,
  type Lecture,
  type Quiz,
  type QuizAttempt,
  type Session,
  type Student,
  type Task,
  type TaskSubmission,
  type Teacher,
} from "./supabase";
import { percentOf } from "./config";

/**
 * 출석·과제·성적을 한 학생 기준으로 모아 주는 곳.
 * 학생 성적표(/grades)와 학부모 열람 페이지(/report/[token])가 같은 함수를 씁니다.
 * 임베드 문법을 쓰지 않고 표마다 따로 읽어 코드에서 합칩니다 (로컬 폴백 때문).
 */

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  present: "출석",
  late: "지각",
  absent: "결석",
  excused: "공결",
};
export const ATTENDANCE_ORDER: AttendanceStatus[] = ["present", "late", "absent", "excused"];

export type TaskState = "graded" | "submitted" | "open" | "missed";

/** 과제 상태: 채점됨 → 제출함 → (기한 지남) 미제출 → 제출 가능 */
export function taskState(task: Task, sub: TaskSubmission | null | undefined): TaskState {
  if (sub?.graded_at) return "graded";
  if (sub) return "submitted";
  if (task.due_at && new Date(task.due_at).getTime() < Date.now()) return "missed";
  return "open";
}
export const TASK_LABEL: Record<TaskState, string> = {
  graded: "채점 완료",
  submitted: "제출함",
  open: "제출 가능",
  missed: "기한 지남",
};

export type CourseReport = {
  course: Course;
  teacher: string | null;
  lectures: { lecture: Lecture; pct: number; assigned: boolean }[];
  sessions: { session: Session; status: AttendanceStatus | null; note: string | null }[];
  attendance: { present: number; late: number; absent: number; excused: number; held: number };
  exams: { exam: Exam; score: number | null; note: string | null }[];
  tasks: { task: Task; submission: TaskSubmission | null; state: TaskState }[];
  quizzes: { lecture: Lecture; quiz: Quiz; best: { score: number; passed: boolean; at: string } | null }[];
};

export type StudentReport = {
  student: Student;
  courses: CourseReport[];
};

export async function studentReport(student: Student): Promise<StudentReport> {
  const sid = student.id;
  const today = new Date().toISOString().slice(0, 10);

  const [enrollRes, assignRes, progRes, attRes, scoreRes, subRes, attemptRes] = await Promise.all([
    db.from("enrollments").select("course_id, status, expires_at").eq("student_id", sid).eq("status", "active"),
    db.from("assignments").select("lecture_id").eq("student_id", sid),
    db.from("progress").select("lecture_id, watched_sec").eq("student_id", sid),
    db.from("attendance").select("*").eq("student_id", sid),
    db.from("exam_scores").select("*").eq("student_id", sid),
    db.from("task_submissions").select("*").eq("student_id", sid),
    db.from("quiz_attempts").select("*").eq("student_id", sid),
  ]);

  const enrolledIds = ((enrollRes.data ?? []) as { course_id: string }[]).map((e) => e.course_id);
  const assignedLectureIds = new Set(((assignRes.data ?? []) as { lecture_id: string }[]).map((a) => a.lecture_id));

  // 강좌 수강이 없어도 회차를 배정받았으면 그 강좌를 포함합니다.
  const { data: assignedLectures } = assignedLectureIds.size
    ? await db.from("lectures").select("id, course_id").in("id", [...assignedLectureIds])
    : { data: [] };
  const courseIds = [
    ...new Set([
      ...enrolledIds,
      ...((assignedLectures ?? []) as { course_id: string | null }[]).map((l) => l.course_id).filter(Boolean),
    ]),
  ] as string[];
  if (courseIds.length === 0) return { student, courses: [] };

  const [courseRows, lectureRows, sessionRows, examRows, taskRows, teacherRows] = await Promise.all([
    db.from("courses").select("*").in("id", courseIds),
    pageAll<Lecture>(() => db.from("lectures").select("*").in("course_id", courseIds).order("lesson_no")),
    pageAll<Session>(() => db.from("sessions").select("*").in("course_id", courseIds).order("session_date")),
    db.from("exams").select("*").in("course_id", courseIds).order("exam_date"),
    db.from("tasks").select("*").in("course_id", courseIds).order("created_at", { ascending: false }),
    db.from("teachers").select("id, name"),
  ]);
  const courses = (courseRows.data ?? []) as Course[];
  const lectureIds = lectureRows.map((l) => l.id);
  const { data: quizRows } = lectureIds.length
    ? await db.from("quizzes").select("*").in("lecture_id", lectureIds)
    : { data: [] };

  const teacherName = new Map(((teacherRows.data ?? []) as Pick<Teacher, "id" | "name">[]).map((t) => [t.id, t.name]));
  const watched = new Map(((progRes.data ?? []) as { lecture_id: string; watched_sec: number }[]).map((p) => [p.lecture_id, p.watched_sec]));
  const attBySession = new Map(((attRes.data ?? []) as Attendance[]).map((a) => [a.session_id, a]));
  const scoreByExam = new Map(((scoreRes.data ?? []) as ExamScore[]).map((s) => [s.exam_id, s]));
  const subByTask = new Map(((subRes.data ?? []) as TaskSubmission[]).map((s) => [s.task_id, s]));
  const attempts = (attemptRes.data ?? []) as QuizAttempt[];
  const quizzes = (quizRows ?? []) as Quiz[];

  const reports: CourseReport[] = courses.map((course) => {
    const lectures = lectureRows.filter((l) => l.course_id === course.id);
    const sessions = sessionRows.filter((s) => s.course_id === course.id);
    const held = sessions.filter((s) => s.session_date <= today);
    const att = { present: 0, late: 0, absent: 0, excused: 0, held: held.length };
    const sessionRows2 = sessions.map((session) => {
      const a = attBySession.get(session.id);
      if (a && session.session_date <= today) att[a.status] += 1;
      return { session, status: a?.status ?? null, note: a?.note ?? null };
    });
    const exams = ((examRows.data ?? []) as Exam[])
      .filter((e) => e.course_id === course.id)
      .map((exam) => ({ exam, score: scoreByExam.get(exam.id)?.score ?? null, note: scoreByExam.get(exam.id)?.note ?? null }));
    const tasks = ((taskRows.data ?? []) as Task[])
      .filter((t) => t.course_id === course.id)
      .map((task) => {
        const submission = subByTask.get(task.id) ?? null;
        return { task, submission, state: taskState(task, submission) };
      });
    const quizList = lectures
      .map((lecture) => {
        const quiz = quizzes.find((q) => q.lecture_id === lecture.id);
        if (!quiz) return null;
        const mine = attempts.filter((a) => a.quiz_id === quiz.id).sort((a, b) => b.score - a.score);
        const best = mine[0] ? { score: mine[0].score, passed: mine[0].passed, at: mine[0].submitted_at } : null;
        return { lecture, quiz, best };
      })
      .filter(Boolean) as CourseReport["quizzes"];

    return {
      course,
      teacher: course.teacher_id ? teacherName.get(course.teacher_id) ?? null : null,
      lectures: lectures.map((lecture) => ({
        lecture,
        pct: percentOf(watched.get(lecture.id) ?? 0, lecture.duration_sec),
        assigned: assignedLectureIds.has(lecture.id),
      })),
      sessions: sessionRows2,
      attendance: att,
      exams,
      tasks,
      quizzes: quizList,
    };
  });

  return { student, courses: reports };
}

/** 강좌를 수강 중인(활성) 학생 명단, 이름순. 출석·점수 표의 행이 됩니다 */
export async function courseRoster(courseId: string): Promise<Student[]> {
  const enrolls = await pageAll<{ student_id: string; expires_at: string | null }>(() =>
    db.from("enrollments").select("student_id, expires_at").eq("course_id", courseId).eq("status", "active")
  );
  const ids = enrolls.filter((e) => !e.expires_at || new Date(e.expires_at).getTime() > Date.now()).map((e) => e.student_id);
  if (!ids.length) return [];
  const students = await pageAll<Student>(() => db.from("students").select("*").in("id", ids).eq("active", true));
  return students.sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

/** "출석 5 · 지각 1 · 결석 1 / 7회" */
export function attendanceLine(a: CourseReport["attendance"]) {
  if (!a.held) return "아직 진행한 수업이 없습니다";
  const parts = [`출석 ${a.present}`];
  if (a.late) parts.push(`지각 ${a.late}`);
  if (a.absent) parts.push(`결석 ${a.absent}`);
  if (a.excused) parts.push(`공결 ${a.excused}`);
  const unmarked = a.held - a.present - a.late - a.absent - a.excused;
  if (unmarked > 0) parts.push(`미체크 ${unmarked}`);
  return `${parts.join(" · ")} / ${a.held}회`;
}

/** 학부모 열람 링크 토큰. URL 에 그대로 들어가므로 짧고 추측 불가능하게 */
export function newParentToken() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let out = "";
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}
