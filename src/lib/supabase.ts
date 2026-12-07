import { createClient } from "@supabase/supabase-js";
import { localDb } from "./localdb";

/**
 * 서버 전용 클라이언트입니다.
 * service role 키는 절대 클라이언트 컴포넌트에서 import 하지 마세요.
 *
 * Supabase 환경변수가 없으면 `lib/localdb.ts` 의 파일 저장소로 자동 전환됩니다.
 * 키 없이도 `npm run dev` 로 전체 흐름을 돌려보기 위한 장치이고,
 * 나중에 키를 채우면 애플리케이션 코드는 그대로 둔 채 진짜 DB로 넘어갑니다.
 */
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export const USING_SUPABASE = Boolean(URL && KEY && !URL.includes("xxxxxxxx"));

export const db: any = USING_SUPABASE
  ? createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  : localDb;

if (!USING_SUPABASE && process.env.NODE_ENV !== "production") {
  console.warn(
    "[db] Supabase 환경변수가 없어 로컬 파일 저장소(.data/db.json)로 실행합니다. " +
      "실제 운영에는 .env.local 에 NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 를 넣으세요."
  );
}

/**
 * Supabase(PostgREST)는 한 번에 최대 1,000행만 돌려줍니다.
 * 학생 수백 명 × 회차 수십 개의 시청·배정 기록처럼 그보다 커질 수 있는 표는 이걸로 읽습니다.
 * build 는 부를 때마다 **새 질의**를 만들어야 합니다: pageAll(() => db.from("progress").select("*").in("lecture_id", ids))
 */
export async function pageAll<T = any>(build: () => any, size = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await build().range(from, from + size - 1);
    if (error) {
      // 표가 아직 없을 때(schema.sql 미실행) 화면 전체가 죽지 않게 — 다른 질의들이 data ?? [] 로 넘기는 것과 같은 태도
      if (process.env.NODE_ENV !== "production") console.warn(`[db] pageAll: ${error.message}`);
      break;
    }
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}

// ── 타입 ───────────────────────────────────────────────────────────

export type Teacher = {
  id: string;
  name: string;
  /** 로그인 아이디 (unique) */
  login_id: string;
  /** scrypt$salt$hash — lib/teacher.ts 가 만들고 검사합니다 */
  password_hash: string;
  /** owner 는 전부, teacher 는 자기 강좌만 */
  role: "owner" | "teacher";
  active: boolean;
  created_at: string;
};

export type Student = {
  id: string;
  name: string;
  phone_last4: string;
  access_code: string;
  /** 학부모 열람 링크 토큰. null 이면 아직 발급 안 함 */
  parent_token: string | null;
  active: boolean;
  note: string | null;
  phone: string | null;
  parent_phone: string | null;
  /** Google 로그인 연결 이메일. 한 학생당 하나, 한 이메일당 한 학생 */
  email: string | null;
  /** live = 현강생(복습용), online = 온라인 전용(결제 수강) */
  student_type: "live" | "online";
};

export type Course = {
  id: string;
  slug: string;
  title: string;
  subject: string | null;
  grade: string | null;
  summary: string | null;
  description: string | null;
  period_days: number;
  capacity: number | null;
  is_published: boolean;
  /** 지난 강좌(녹화만 남음). 강좌 탭 맨 아래 "지난 강좌"에 보입니다 */
  is_archived: boolean;
  /** 담당 선생님. null 이면 원장만 손댈 수 있습니다 */
  teacher_id: string | null;
  // ── 강좌표(카탈로그) 정보. 표시용이며 결제와 무관 ──
  /** M1-1, HS2-1, CSAT-2 … */
  code: string | null;
  /** 기본 · 심화 · 경시 · 수능 · 논술 · 면접 */
  track: string | null;
  /** 중등 · 고등 · 경시 전문대비 · 수능 실전 · 수리논술 · 구술면접 */
  category: string | null;
  /** 다루는 단원 */
  curriculum: string | null;
  /** 선수 과정 */
  prerequisite: string | null;
  hours_per_session: number | null;
  sessions_per_week: number | null;
  total_hours: number | null;
  /** 수강료 안내(원). 결제 기능은 없고 안내만 */
  tuition: number | null;
  tuition_discount: number | null;
  sort_order: number;
  // ── 현장 강의 시간표 ──
  /** 수업 요일. "월,수" 처럼 쉼표로 이어 저장 */
  days: string | null;
  /** "19:00~22:00" */
  time_text: string | null;
  /** 개강일 YYYY-MM-DD */
  start_date: string | null;
  room: string | null;
  // ── 온라인 판매(수강신청·결제) 금액. 안내용 tuition 과 섞지 말 것 — 이쪽이 실제 결제 금액 ──
  /** 정가(원) */
  price: number;
  /** 할인가. 없으면 정가로 판매 */
  sale_price: number | null;
  /** 기존 수강생용 무료 강좌 */
  is_free: boolean;
  // ── 공개 온라인 강의 플랫폼 ──
  /** 공개 메인·공개 상세에 노출 (is_published 와 별개: 공개 랜딩 노출 여부) */
  is_public: boolean;
  /** 강좌 포인트 색 (#RRGGBB). null 이면 브랜드색 */
  accent_color: string | null;
  created_at: string;
};

export type VideoSource = "vimeo" | "youtube";

export type Lecture = {
  id: string;
  lesson_no: number;
  title: string;
  lesson_date: string;
  /** 단원 이름. 강좌 화면에서 회차를 이 이름으로 묶습니다 */
  unit: string | null;
  source: VideoSource;
  vimeo_id: string;
  duration_sec: number;
  course_id: string | null;
  is_preview: boolean;
  summary: string | null;
  /** 영상 썸네일 URL. 외부(YouTube/Vimeo) 또는 /api/thumb/<id>. 없으면 회색 칸 */
  thumbnail_url: string | null;
  /** 직접 올린 썸네일의 버킷 경로 */
  thumbnail_path: string | null;
};

export type Material = {
  id: string;
  lecture_id: string | null;
  course_id: string | null;
  title: string;
  /** 외부 링크 자료의 주소. 올린 파일이면 "" 이고 storage_path 를 씁니다 */
  url: string;
  /** pdf·link 는 예전부터, file 은 올린 파일 중 PDF 가 아닌 것 */
  kind: "pdf" | "link" | "file";
  /** 버킷 안 경로. null 이면 외부 링크 자료 */
  storage_path: string | null;
  size_bytes: number | null;
  /** 자료실 구역 이름(강의 노트·과제·시험 대비…). 강좌 공통 자료에만 씁니다. null 이면 "일반 자료" */
  section: string | null;
  created_at: string;
};

export type Enrollment = {
  id: string;
  student_id: string;
  course_id: string;
  /** manual = 선생님이 열어 줌, payment = 학생이 결제 */
  source: "manual" | "payment";
  /** 결제로 생긴 수강이면 주문 추적 */
  order_id: string | null;
  status: "active" | "canceled" | "expired";
  started_at: string;
  expires_at: string | null;
};

export type OrderStatus = "pending" | "paid" | "canceled" | "failed" | "refunded";

export type Order = {
  id: string;
  /** 가맹점 주문번호 (PG에 넘기는 값) */
  order_no: string;
  student_id: string;
  course_id: string;
  /** 주문 당시 강좌명 (강좌명이 바뀌어도 영수증은 그대로) */
  course_title: string;
  list_price: number;
  discount: number;
  amount: number;
  coupon_code: string | null;
  status: OrderStatus;
  pg_provider: string | null;
  payment_id: string | null;
  pay_method: string | null;
  receipt_url: string | null;
  fail_reason: string | null;
  refund_amount: number;
  paid_at: string | null;
  canceled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Coupon = {
  id: string;
  code: string;
  kind: "percent" | "amount";
  value: number;
  /** null 이면 전 강좌 */
  course_id: string | null;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  active: boolean;
  created_at: string;
};

export type Session = {
  id: string;
  course_id: string;
  session_no: number;
  session_date: string;
  start_time: string | null;
  end_time: string | null;
  room: string | null;
  zoom_url: string | null;
  topic: string | null;
  created_at: string;
};

export type AttendanceStatus = "present" | "late" | "absent" | "excused";

export type Attendance = {
  id: string;
  session_id: string;
  student_id: string;
  status: AttendanceStatus;
  note: string | null;
  marked_at: string;
};

export type Task = {
  id: string;
  course_id: string;
  lecture_id: string | null;
  title: string;
  body: string | null;
  due_at: string | null;
  max_score: number;
  allow_file: boolean;
  created_by: string | null;
  created_at: string;
};

export type TaskSubmission = {
  id: string;
  task_id: string;
  student_id: string;
  body: string | null;
  storage_path: string | null;
  file_name: string | null;
  size_bytes: number | null;
  submitted_at: string;
  score: number | null;
  feedback: string | null;
  graded_at: string | null;
  graded_by: string | null;
};

export type Exam = {
  id: string;
  course_id: string;
  title: string;
  exam_date: string | null;
  max_score: number;
  created_at: string;
};

export type ExamScore = {
  id: string;
  exam_id: string;
  student_id: string;
  score: number;
  note: string | null;
  updated_at: string;
};

export type Progress = {
  student_id: string;
  lecture_id: string;
  watched_sec: number;
  last_position_sec: number;
  updated_at: string;
};

export type Quiz = {
  id: string;
  lecture_id: string;
  title: string;
  pass_score: number;
};

export type QuizQuestion = {
  id: string;
  quiz_id: string;
  seq: number;
  body: string;
  choices: string[];
  answer: number;
  explanation: string | null;
};

export type QuizAttempt = {
  id: string;
  quiz_id: string;
  student_id: string;
  answers: number[];
  score: number;
  passed: boolean;
  submitted_at: string;
};

export type Notice = {
  id: string;
  title: string;
  body: string;
  course_id: string | null;
  pinned: boolean;
  created_at: string;
};

export type Question = {
  id: string;
  student_id: string;
  lecture_id: string | null;
  body: string;
  /** 영상의 어느 지점(초)에 대한 질문인지. 회차와 무관한 질문이면 null */
  at_sec: number | null;
  /** true 면 본인과 선생님만 봅니다. false 면 같은 회차를 보는 학생 모두에게 댓글처럼 보입니다 */
  is_private: boolean;
  answer: string | null;
  answered_at: string | null;
  /** 답한 선생님. 마스터 비밀번호로 답하면 null */
  answered_by: string | null;
  created_at: string;
};

/** 자유게시판 글 */
export type Post = {
  id: string;
  student_id: string;
  title: string;
  body: string;
  /** 상단 고정 (관리자 moderation). 기본 false */
  pinned: boolean;
  created_at: string;
};

/** 자유게시판 댓글 */
export type PostComment = {
  id: string;
  post_id: string;
  student_id: string;
  body: string;
  created_at: string;
};
