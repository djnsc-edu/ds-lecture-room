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

// ── 타입 ───────────────────────────────────────────────────────────

export type Student = {
  id: string;
  name: string;
  phone_last4: string;
  access_code: string;
  active: boolean;
  note: string | null;
  phone: string | null;
  parent_phone: string | null;
};

export type Course = {
  id: string;
  slug: string;
  title: string;
  subject: string | null;
  grade: string | null;
  summary: string | null;
  description: string | null;
  price: number;
  sale_price: number | null;
  period_days: number;
  capacity: number | null;
  is_published: boolean;
  is_free: boolean;
  created_at: string;
};

export type VideoSource = "vimeo" | "youtube";

export type Lecture = {
  id: string;
  lesson_no: number;
  title: string;
  lesson_date: string;
  source: VideoSource;
  vimeo_id: string;
  duration_sec: number;
  course_id: string | null;
  is_preview: boolean;
  summary: string | null;
};

export type Material = {
  id: string;
  lecture_id: string | null;
  course_id: string | null;
  title: string;
  url: string;
  kind: "pdf" | "link";
};

export type Enrollment = {
  id: string;
  student_id: string;
  course_id: string;
  order_id: string | null;
  source: "manual" | "payment";
  status: "active" | "canceled" | "expired";
  started_at: string;
  expires_at: string | null;
};

export type OrderStatus = "pending" | "paid" | "canceled" | "failed" | "refunded";

export type Order = {
  id: string;
  order_no: string;
  student_id: string;
  course_id: string;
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
};

export type Coupon = {
  id: string;
  code: string;
  kind: "percent" | "amount";
  value: number;
  course_id: string | null;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  active: boolean;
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
  created_at: string;
};
