#!/usr/bin/env node
/**
 * 데모 데이터 넣기 — `npm run seed`
 *
 * Supabase 키가 없을 때 쓰는 로컬 저장소(.data/db.json)를 채웁니다.
 * 처음 켜자마자 강좌·결제·퀴즈까지 전부 눌러볼 수 있게 하려는 용도이고,
 * 실제 운영 데이터와는 아무 상관이 없습니다.
 *
 * 이미 파일이 있으면 덮어씁니다. 지우려면 .data/db.json 을 삭제하세요.
 */
import { randomUUID as uuid, randomBytes, scryptSync } from "node:crypto";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const FILE = join(process.cwd(), ".data", "db.json");

if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.log(
    "Supabase 환경변수가 설정돼 있습니다.\n" +
      "이 스크립트는 로컬 파일 저장소만 채웁니다 — Supabase 쪽은 supabase/schema.sql 을 실행하세요."
  );
}

const now = new Date();
const iso = (daysAgo = 0) => new Date(now.getTime() - daysAgo * 86400000).toISOString();
const day = (daysAgo = 0) => iso(daysAgo).slice(0, 10);
const later = (days) => new Date(now.getTime() + days * 86400000).toISOString();

// ── 선생님 ──────────────────────────────────────────────────────────
// lib/teacher.ts 와 같은 형식(scrypt$salt$hash). 데모 비밀번호는 둘 다 1234.
const hashPassword = (pw) => {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${scryptSync(pw, salt, 64).toString("hex")}`;
};
const teachers = [
  { id: uuid(), name: "구경호", login_id: "owner", password_hash: hashPassword("1234"), role: "owner", active: true, created_at: iso(60) },
  { id: uuid(), name: "김민수", login_id: "minsu", password_hash: hashPassword("1234"), role: "teacher", active: true, created_at: iso(30) },
];
const [ownerT, teacherT] = teachers;

// ── 학생 ────────────────────────────────────────────────────────────
const students = [
  { name: "김서현", code: "418302", last4: "4821", note: "고2 · 대전여고", phone: "01048214821" },
  { name: "박준호", code: "735619", last4: "1170", note: "고2 · 충남고", phone: "01011701170" },
  { name: "이지우", code: "290184", last4: "6634", note: "고1 · 대전고", phone: "01066346634" },
  { name: "최민재", code: "561027", last4: "9205", note: "고1 · 서대전고", phone: "01092059205" },
].map((s) => ({
  id: uuid(),
  name: s.name,
  phone: s.phone,
  parent_phone: "01000000000",
  phone_last4: s.last4,
  access_code: s.code,
  parent_token: null,
  active: true,
  note: s.note,
  created_at: iso(60),
}));

// ── 강좌 ────────────────────────────────────────────────────────────
const courses = [
  {
    id: uuid(),
    slug: "h2-1",
    code: "H2-1",
    track: "기본",
    category: "고등",
    days: "월,수",
    time_text: "19:00~22:00",
    start_date: day(-3),
    room: "2강의실",
    title: "대수 (일반선택 · 구 수학Ⅰ)",
    subject: "수학",
    grade: "고2",
    summary: "주 2회 50분, 총 4회차. 내신 대비 지수·로그 단원 완성",
    description:
      "지수법칙부터 로그함수 그래프까지 한 단원을 끊지 않고 끝냅니다.\n" +
      "매 회차 끝에 확인 문제가 있어서, 그날 배운 걸 바로 점검할 수 있습니다.\n\n" +
      "· 대상: 지수로그 단원을 처음 배우거나 한 번 더 정리하고 싶은 고2\n" +
      "· 준비물: 학교 교과서, 필기도구",
    period_days: 90,
    capacity: null,
    is_published: true,
    teacher_id: ownerT.id,
    created_at: iso(40),
  },
  {
    id: uuid(),
    slug: "m3-1",
    code: "M3-1",
    track: "기본",
    category: "중등",
    days: "화,목",
    time_text: "17:00~20:00",
    start_date: day(4),
    room: "1강의실",
    title: "중3 1학기",
    subject: "수학",
    grade: "고1",
    summary: "주 1회 50분, 총 2회차. 그래프가 눈에 보이게",
    description:
      "이차함수를 식으로만 외우던 학생을 위한 강좌입니다.\n" +
      "꼭짓점과 축을 그림으로 먼저 잡고 식을 세우는 순서로 갑니다.",
    period_days: 60,
    capacity: null,
    is_published: true,
    teacher_id: teacherT.id,
    created_at: iso(25),
  },
];

const [exp, quad] = courses;

// ── 강의 ────────────────────────────────────────────────────────────
// 영상 ID는 시험용 샘플입니다. 관리자 화면에서 실제 링크로 바꿔 끼우세요.
const SAMPLE_YT = "aqz-KE-bpKQ";

const lectures = [
  {
    course: exp, no: 1, title: "지수법칙 다시 세우기", ago: 21, preview: true,
    summary: "지수가 자연수일 때의 규칙을 정수·유리수로 넓히는 과정을 따라갑니다.",
  },
  {
    course: exp, no: 2, title: "지수함수의 그래프", ago: 17, preview: false,
    summary: "밑이 1보다 클 때와 작을 때 그래프가 어떻게 뒤집히는지 봅니다.",
  },
  {
    course: exp, no: 3, title: "로그의 정의와 성질", ago: 12, preview: false,
    summary: "로그를 '지수를 거꾸로 읽는 법'으로 이해합니다.",
  },
  {
    course: exp, no: 4, title: "로그함수의 그래프", ago: 5, preview: false,
    summary: "지수함수와 로그함수가 y=x에 대해 대칭인 이유.",
  },
  {
    course: quad, no: 1, title: "이차함수의 꼭짓점 찾기", ago: 14, preview: true,
    summary: "완전제곱식으로 고쳐서 꼭짓점을 바로 읽습니다.",
  },
  {
    course: quad, no: 2, title: "이차함수와 직선의 교점", ago: 7, preview: false,
    summary: "판별식이 교점 개수를 알려주는 원리.",
  },
].map((l) => ({
  id: uuid(),
  lesson_no: l.no,
  title: l.title,
  lesson_date: day(l.ago),
  source: "youtube",
  vimeo_id: SAMPLE_YT,
  duration_sec: 3000,
  course_id: l.course.id,
  is_preview: l.preview,
  summary: l.summary,
  created_at: iso(l.ago),
}));

const expLectures = lectures.filter((l) => l.course_id === exp.id);
const quadLectures = lectures.filter((l) => l.course_id === quad.id);

// ── 수강 · 배정 ──────────────────────────────────────────────────────
const enrollments = [];
const assignments = [];
const progress = [];

function enroll(student, course, courseLectures, source, pcts) {
  enrollments.push({
    id: uuid(),
    student_id: student.id,
    course_id: course.id,
    source,
    status: "active",
    started_at: iso(20),
    expires_at: later(course.period_days - 20),
    created_at: iso(20),
  });

  courseLectures.forEach((l, i) => {
    assignments.push({
      id: uuid(),
      student_id: student.id,
      lecture_id: l.id,
      due_date: null,
      source: "enrollment",
      created_at: iso(20),
    });
    const pct = pcts[i] ?? 0;
    if (pct > 0) {
      const watched = Math.round((l.duration_sec * pct) / 100);
      progress.push({
        id: uuid(),
        student_id: student.id,
        lecture_id: l.id,
        watched_sec: watched,
        last_position_sec: watched,
        first_viewed_at: iso(10),
        updated_at: iso(2),
      });
    }
  });
}

enroll(students[0], exp, expLectures, "manual", [100, 97, 92, 61]);
enroll(students[1], exp, expLectures, "manual", [100, 88, 34, 0]);
enroll(students[2], quad, quadLectures, "manual", [95, 40]);
enroll(students[3], quad, quadLectures, "manual", [0, 0]);

// ── 주문 ────────────────────────────────────────────────────────────

// ── 쿠폰 ────────────────────────────────────────────────────────────

// ── 자료 ────────────────────────────────────────────────────────────
const materials = [
  {
    id: uuid(),
    lecture_id: expLectures[0].id,
    course_id: null,
    title: "1회차 지수법칙 요약 정리",
    url: "https://www.example.com/ds/exp-01.pdf",
    kind: "pdf",
    created_at: iso(21),
  },
  {
    id: uuid(),
    lecture_id: null,
    course_id: exp.id,
    title: "지수로그 단원 전체 문제지",
    url: "https://www.example.com/ds/exp-workbook.pdf",
    kind: "pdf",
    created_at: iso(38),
  },
];

// ── 퀴즈 ────────────────────────────────────────────────────────────
const quizId = uuid();
// 확인 문제 데모는 뺐습니다 (2026-09 원장 요청). 관리자 화면에서 회차마다 직접 출제합니다.
const quizzes = [];
const quiz_questions = [];
const quiz_attempts = [];

const notices = [
  {
    id: uuid(),
    title: "추석 주간 수업 일정 안내",
    body:
      "추석 연휴(9/28~9/30) 동안은 대면 수업을 쉽니다.\n" +
      "대신 그 주 녹화본을 미리 올려 두겠습니다. 연휴 끝나기 전까지 한 번씩 보고 오면 좋겠습니다.",
    course_id: null,
    pinned: true,
    created_at: iso(4),
  },
  {
    id: uuid(),
    title: "확인 문제 기능이 생겼습니다",
    body:
      "회차 영상 아래에 확인 문제가 붙습니다.\n" +
      "채점은 바로 되고, 틀린 문제는 해설이 같이 나옵니다. 점수는 선생님도 볼 수 있습니다.",
    course_id: null,
    pinned: false,
    created_at: iso(9),
  },
];

const questions = [
  {
    id: uuid(),
    student_id: students[1].id,
    lecture_id: expLectures[2].id,
    body: "로그 밑변환 공식이 왜 성립하는지 이 부분 설명이 잘 이해가 안 됐습니다. 한 번 더 봐도 헷갈려요.",
    at_sec: 34 * 60 + 12,
    is_private: false,
    answer: null,
    answered_at: null,
    created_at: iso(2),
  },
  {
    id: uuid(),
    student_id: students[0].id,
    lecture_id: expLectures[1].id,
    body: "지수함수 그래프에서 점근선이 항상 x축인가요?",
    at_sec: 21 * 60 + 40,
    is_private: false,
    answer:
      "평행이동을 하지 않은 y = aˣ 이면 점근선이 x축(y=0)이 맞습니다.\n" +
      "y = aˣ + k 처럼 위아래로 옮기면 점근선도 같이 y = k 로 옮겨갑니다. 그래프를 그릴 때 점근선부터 긋는 습관을 들이면 실수가 줄어요.",
    answered_at: iso(5),
    answered_by: ownerT.id,
    created_at: iso(6),
  },
  {
    id: uuid(),
    student_id: students[2].id,
    lecture_id: expLectures[1].id,
    body: "숙제 3번을 아직 못 풀었는데 다음 수업 전까지 내도 될까요?",
    at_sec: null,
    is_private: true,
    answer: null,
    answered_at: null,
    created_at: iso(1),
  },
];

// ── 수업 일정 · 출석 · 과제 · 시험 (H2-1 대수 강좌) ─────────────────────
const sessions = [
  { id: uuid(), course_id: exp.id, session_no: 1, session_date: day(9), start_time: "19:00", end_time: "22:00", room: "2강의실", zoom_url: null, topic: "지수법칙 · 거듭제곱근", created_at: iso(10) },
  { id: uuid(), course_id: exp.id, session_no: 2, session_date: day(7), start_time: "19:00", end_time: "22:00", room: "2강의실", zoom_url: null, topic: "지수함수 그래프", created_at: iso(8) },
  { id: uuid(), course_id: exp.id, session_no: 3, session_date: day(2), start_time: "19:00", end_time: "22:00", room: "2강의실", zoom_url: null, topic: "로그의 정의와 성질", created_at: iso(3) },
  { id: uuid(), course_id: exp.id, session_no: 4, session_date: day(-5), start_time: "19:00", end_time: "22:00", room: "2강의실", zoom_url: null, topic: "로그함수 (예정)", created_at: iso(1) },
];
const attendance = [];
for (const s of sessions.slice(0, 3)) {
  attendance.push({ id: uuid(), session_id: s.id, student_id: students[0].id, status: "present", note: null, marked_at: s.created_at });
  attendance.push({ id: uuid(), session_id: s.id, student_id: students[1].id, status: s.session_no === 2 ? "late" : s.session_no === 3 ? "absent" : "present", note: s.session_no === 3 ? "학교 행사" : null, marked_at: s.created_at });
}
const tasks = [
  { id: uuid(), course_id: exp.id, lecture_id: expLectures[1].id, title: "지수함수 그래프 그리기 10문제", body: "교재 42~43쪽. 풀이 과정을 사진으로 찍어 올리거나, 답만 글로 적어도 됩니다.", due_at: later(3), max_score: 100, allow_file: true, created_by: ownerT.id, created_at: iso(4) },
  { id: uuid(), course_id: exp.id, lecture_id: null, title: "로그 성질 증명 정리", body: "log(ab) = log a + log b 를 지수법칙에서 유도하는 과정을 써 오세요.", due_at: later(-1), max_score: 10, allow_file: true, created_by: ownerT.id, created_at: iso(6) },
];
const task_submissions = [
  { id: uuid(), task_id: tasks[1].id, student_id: students[0].id, body: "a = 10^x, b = 10^y 로 두면 ab = 10^(x+y) 이므로 log(ab) = x + y = log a + log b 입니다.", storage_path: null, file_name: null, size_bytes: null, submitted_at: iso(2), score: 9, feedback: "밑이 10일 때뿐 아니라 일반적인 밑 a 로도 써 보면 완벽해요.", graded_at: iso(1), graded_by: ownerT.id },
  { id: uuid(), task_id: tasks[1].id, student_id: students[1].id, body: "아직 잘 모르겠습니다. 수업 때 다시 여쭤볼게요.", storage_path: null, file_name: null, size_bytes: null, submitted_at: iso(1), score: null, feedback: null, graded_at: null, graded_by: null },
];
const exams = [
  { id: uuid(), course_id: exp.id, title: "지수 단원 평가", exam_date: day(6), max_score: 100, created_at: iso(6) },
  { id: uuid(), course_id: exp.id, title: "로그 단원 평가", exam_date: day(1), max_score: 100, created_at: iso(1) },
];
const exam_scores = [
  { id: uuid(), exam_id: exams[0].id, student_id: students[0].id, score: 92, note: null, updated_at: iso(6) },
  { id: uuid(), exam_id: exams[0].id, student_id: students[1].id, score: 71, note: "서술형 3번 실수", updated_at: iso(6) },
  { id: uuid(), exam_id: exams[1].id, student_id: students[0].id, score: 88, note: null, updated_at: iso(1) },
];
// 회차 단원 이름
for (const l of expLectures) l.unit = l.lesson_no <= 2 ? "지수" : "로그";

// ── 쓰기 ────────────────────────────────────────────────────────────
const store = {
  teachers,
  students,
  courses,
  lectures,
  materials,
  assignments,
  enrollments,
  progress,
  quizzes,
  quiz_questions,
  quiz_attempts,
  notices,
  questions,
  sessions,
  attendance,
  tasks,
  task_submissions,
  exams,
  exam_scores,
};

mkdirSync(dirname(FILE), { recursive: true });
const had = existsSync(FILE);
writeFileSync(FILE, JSON.stringify(store, null, 2), "utf8");

console.log(`${had ? "덮어썼습니다" : "만들었습니다"}: ${FILE}`);
console.log("");
console.log("  학생 로그인 (이름 / 코드)");
for (const s of students) console.log(`    ${s.name}  ${s.access_code}   ${s.note}`);
console.log("");
console.log(`  관리자: /admin`);
console.log(`    원장   구경호  아이디 owner / 비밀번호 1234`);
console.log(`    선생님 김민수  아이디 minsu / 비밀번호 1234   (고1 이차함수 강좌만 보임)`);
console.log(`    아이디 없이 .env.local 의 ADMIN_PASSWORD 로도 원장 권한 로그인`);
console.log("");
console.log("  영상 ID는 샘플입니다. /admin/lectures 에서 실제 링크로 바꿔 끼우세요.");
