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
import { randomUUID as uuid } from "node:crypto";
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
  active: true,
  note: s.note,
  created_at: iso(60),
}));

// ── 강좌 ────────────────────────────────────────────────────────────
const courses = [
  {
    id: uuid(),
    slug: "go2-exp-log",
    title: "고2 수학 · 지수로그 집중",
    subject: "수학",
    grade: "고2",
    summary: "주 2회 50분, 총 4회차. 내신 대비 지수·로그 단원 완성",
    description:
      "지수법칙부터 로그함수 그래프까지 한 단원을 끊지 않고 끝냅니다.\n" +
      "매 회차 끝에 확인 문제가 있어서, 그날 배운 걸 바로 점검할 수 있습니다.\n\n" +
      "· 대상: 지수로그 단원을 처음 배우거나 한 번 더 정리하고 싶은 고2\n" +
      "· 준비물: 학교 교과서, 필기도구",
    price: 120000,
    sale_price: 96000,
    period_days: 90,
    capacity: null,
    is_published: true,
    is_free: false,
    created_at: iso(40),
  },
  {
    id: uuid(),
    slug: "go1-quadratic",
    title: "고1 수학 · 이차함수 기초",
    subject: "수학",
    grade: "고1",
    summary: "주 1회 50분, 총 2회차. 그래프가 눈에 보이게",
    description:
      "이차함수를 식으로만 외우던 학생을 위한 강좌입니다.\n" +
      "꼭짓점과 축을 그림으로 먼저 잡고 식을 세우는 순서로 갑니다.",
    price: 60000,
    sale_price: null,
    period_days: 60,
    capacity: null,
    is_published: true,
    is_free: false,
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
    order_id: null,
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

enroll(students[0], exp, expLectures, "payment", [100, 97, 92, 61]);
enroll(students[1], exp, expLectures, "payment", [100, 88, 34, 0]);
enroll(students[2], quad, quadLectures, "manual", [95, 40]);
enroll(students[3], quad, quadLectures, "manual", [0, 0]);

// ── 주문 ────────────────────────────────────────────────────────────
const orders = [
  {
    id: uuid(),
    order_no: "DS20260820-A1C3E9",
    student_id: students[0].id,
    course_id: exp.id,
    course_title: exp.title,
    list_price: 96000,
    discount: 9600,
    amount: 86400,
    coupon_code: "FIRST10",
    status: "paid",
    pg_provider: "test",
    payment_id: "TEST-DS20260820-A1C3E9",
    pay_method: "테스트",
    receipt_url: null,
    fail_reason: null,
    refund_amount: 0,
    paid_at: iso(20),
    canceled_at: null,
    created_at: iso(20),
    updated_at: iso(20),
  },
  {
    id: uuid(),
    order_no: "DS20260824-77B20D",
    student_id: students[1].id,
    course_id: exp.id,
    course_title: exp.title,
    list_price: 96000,
    discount: 0,
    amount: 96000,
    coupon_code: null,
    status: "paid",
    pg_provider: "test",
    payment_id: "TEST-DS20260824-77B20D",
    pay_method: "테스트",
    receipt_url: null,
    fail_reason: null,
    refund_amount: 0,
    paid_at: iso(16),
    canceled_at: null,
    created_at: iso(16),
    updated_at: iso(16),
  },
  {
    id: uuid(),
    order_no: "DS20260912-3F0A55",
    student_id: students[3].id,
    course_id: quad.id,
    course_title: quad.title,
    list_price: 60000,
    discount: 0,
    amount: 60000,
    coupon_code: null,
    status: "pending",
    pg_provider: null,
    payment_id: null,
    pay_method: null,
    receipt_url: null,
    fail_reason: null,
    refund_amount: 0,
    paid_at: null,
    canceled_at: null,
    created_at: iso(3),
    updated_at: iso(3),
  },
];

// ── 쿠폰 ────────────────────────────────────────────────────────────
const coupons = [
  {
    id: uuid(),
    code: "FIRST10",
    kind: "percent",
    value: 10,
    course_id: null,
    max_uses: 50,
    used_count: 1,
    expires_at: null,
    active: true,
    created_at: iso(40),
  },
  {
    id: uuid(),
    code: "WELCOME20000",
    kind: "amount",
    value: 20000,
    course_id: exp.id,
    max_uses: null,
    used_count: 0,
    expires_at: day(-30),
    active: true,
    created_at: iso(10),
  },
];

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
const quizzes = [
  {
    id: quizId,
    lecture_id: expLectures[0].id,
    title: "1회차 확인 문제",
    pass_score: 60,
    created_at: iso(21),
  },
];

const quiz_questions = [
  {
    body: "a ≠ 0 일 때, a⁰ 의 값은?",
    choices: ["0", "1", "a", "정의되지 않는다"],
    answer: 1,
    explanation: "aᵐ ÷ aᵐ = a⁰ 이고 같은 수를 나누면 1이므로 a⁰ = 1 입니다.",
  },
  {
    body: "2³ × 2⁴ 를 간단히 하면?",
    choices: ["2⁷", "2¹²", "4⁷", "2^(3/4)"],
    answer: 0,
    explanation: "밑이 같은 수의 곱은 지수를 더합니다. 3 + 4 = 7.",
  },
  {
    body: "8^(1/3) 의 값은?",
    choices: ["2", "3", "4", "1/2"],
    answer: 0,
    explanation: "세제곱해서 8이 되는 수를 찾으면 됩니다. 2³ = 8.",
  },
].map((q, i) => ({
  id: uuid(),
  quiz_id: quizId,
  seq: i + 1,
  body: q.body,
  choices: q.choices,
  answer: q.answer,
  explanation: q.explanation,
  created_at: iso(21),
}));

const quiz_attempts = [
  {
    id: uuid(),
    quiz_id: quizId,
    student_id: students[0].id,
    answers: [1, 0, 0],
    score: 100,
    passed: true,
    submitted_at: iso(18),
  },
];

// ── 공지 · 질문 ──────────────────────────────────────────────────────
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

// ── 쓰기 ────────────────────────────────────────────────────────────
const store = {
  students,
  courses,
  lectures,
  materials,
  assignments,
  enrollments,
  orders,
  coupons,
  progress,
  quizzes,
  quiz_questions,
  quiz_attempts,
  notices,
  questions,
};

mkdirSync(dirname(FILE), { recursive: true });
const had = existsSync(FILE);
writeFileSync(FILE, JSON.stringify(store, null, 2), "utf8");

console.log(`${had ? "덮어썼습니다" : "만들었습니다"}: ${FILE}`);
console.log("");
console.log("  학생 로그인 (이름 / 코드)");
for (const s of students) console.log(`    ${s.name}  ${s.access_code}   ${s.note}`);
console.log("");
console.log(`  관리자: /admin  —  비밀번호는 .env.local 의 ADMIN_PASSWORD`);
console.log("");
console.log("  영상 ID는 샘플입니다. /admin/lectures 에서 실제 링크로 바꿔 끼우세요.");
