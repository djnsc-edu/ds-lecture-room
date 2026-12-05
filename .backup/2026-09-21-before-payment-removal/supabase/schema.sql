-- 도성학원 강의실 · 데이터베이스 스키마
-- Supabase 대시보드 > SQL Editor 에 통째로 붙여넣고 실행하세요.
-- 여러 번 실행해도 안전합니다 (if not exists / add column if not exists).

create extension if not exists "pgcrypto";

-- ════════════════════════════════════════════════════════════════════
--  1. 사람
-- ════════════════════════════════════════════════════════════════════

-- 학생 --------------------------------------------------------------
create table if not exists students (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  phone_last4  text not null,                 -- 워터마크·동명이인 구분용
  access_code  text not null unique,          -- 로그인 코드 6자리
  active       boolean not null default true,
  note         text,                          -- 학년, 학교 등 메모
  created_at   timestamptz not null default now()
);

-- 결제·환불 안내에 필요한 최소 정보. 이메일 회원가입은 여전히 없습니다.
alter table students add column if not exists phone        text;
alter table students add column if not exists parent_phone text;

-- ════════════════════════════════════════════════════════════════════
--  2. 강좌 · 강의
-- ════════════════════════════════════════════════════════════════════

-- 강좌: 결제와 수강신청의 단위 (강의 여러 개를 묶음) --------------------
create table if not exists courses (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,          -- /courses/{slug}
  title         text not null,
  subject       text,                          -- 수학, 과학 …
  grade         text,                          -- 고1, 고2 …
  summary       text,                          -- 목록 카드의 한 줄
  description   text,                          -- 상세 설명 (줄바꿈 유지)
  price         int  not null default 0,       -- 정가 (원)
  sale_price    int,                           -- 할인가. 없으면 정가로 판매
  period_days   int  not null default 90,      -- 결제 후 수강 가능 일수
  capacity      int,                           -- 정원. null이면 무제한
  is_published  boolean not null default false,
  is_free       boolean not null default false,-- 기존 수강생용 무료 강좌
  created_at    timestamptz not null default now()
);

-- 강의 (수업 녹화 1회차 = 1행) ----------------------------------------
create table if not exists lectures (
  id           uuid primary key default gen_random_uuid(),
  lesson_no    int not null,
  title        text not null,
  lesson_date  date not null,
  source       text not null default 'vimeo'
               check (source in ('vimeo', 'youtube')),
  vimeo_id     text not null,                 -- Vimeo 영상 번호 또는 YouTube 영상 ID
  duration_sec int not null default 3000,     -- 기본 50분
  created_at   timestamptz not null default now()
);

-- 강의를 강좌에 소속시킵니다. null이면 강좌 없이 개별 배정만 받는 강의입니다.
alter table lectures add column if not exists course_id  uuid references courses(id) on delete set null;
alter table lectures add column if not exists is_preview boolean not null default false;
alter table lectures add column if not exists summary    text;

-- 수업 자료 (PDF·링크) ------------------------------------------------
create table if not exists materials (
  id          uuid primary key default gen_random_uuid(),
  lecture_id  uuid references lectures(id) on delete cascade,
  course_id   uuid references courses(id) on delete cascade,
  title       text not null,
  url         text not null,
  kind        text not null default 'pdf' check (kind in ('pdf', 'link')),
  created_at  timestamptz not null default now()
);

-- ════════════════════════════════════════════════════════════════════
--  3. 수강 자격
-- ════════════════════════════════════════════════════════════════════

-- 배정: 어떤 학생이 어떤 강의를 볼 수 있는가 ---------------------------
-- 1:1 과외용 개별 배정. 결제로 수강이 생기면 여기에도 자동으로 채워집니다.
create table if not exists assignments (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references students(id) on delete cascade,
  lecture_id  uuid not null references lectures(id) on delete cascade,
  due_date    date,                           -- 시청 기한 (없으면 무제한)
  created_at  timestamptz not null default now(),
  unique (student_id, lecture_id)
);
alter table assignments add column if not exists source text not null default 'manual';

-- 수강: 강좌 단위. 결제 또는 선생님의 수동 등록으로 생깁니다. ------------
create table if not exists enrollments (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references students(id) on delete cascade,
  course_id   uuid not null references courses(id) on delete cascade,
  order_id    uuid,                            -- 결제로 생긴 경우
  source      text not null default 'manual' check (source in ('manual', 'payment')),
  status      text not null default 'active'  check (status in ('active', 'canceled', 'expired')),
  started_at  timestamptz not null default now(),
  expires_at  timestamptz,                     -- null이면 무기한
  created_at  timestamptz not null default now(),
  unique (student_id, course_id)
);

-- ════════════════════════════════════════════════════════════════════
--  4. 결제
-- ════════════════════════════════════════════════════════════════════

-- 주문 ---------------------------------------------------------------
create table if not exists orders (
  id            uuid primary key default gen_random_uuid(),
  order_no      text not null unique,          -- 가맹점 주문번호 (PG에 넘기는 값)
  student_id    uuid not null references students(id) on delete cascade,
  course_id     uuid not null references courses(id) on delete cascade,
  course_title  text not null,                 -- 주문 당시 이름 (강좌명이 바뀌어도 영수증은 그대로)
  list_price    int not null default 0,        -- 할인 전 금액
  discount      int not null default 0,        -- 쿠폰 할인액
  amount        int not null default 0,        -- 실제 결제 금액
  coupon_code   text,
  status        text not null default 'pending'
                check (status in ('pending', 'paid', 'canceled', 'failed', 'refunded')),
  pg_provider   text,                          -- 'portone' | 'test'
  payment_id    text,                          -- 포트원 paymentId
  pay_method    text,                          -- 카드, 계좌이체 …
  receipt_url   text,
  fail_reason   text,
  refund_amount int not null default 0,
  paid_at       timestamptz,
  canceled_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists orders_student_idx on orders (student_id);
create index if not exists orders_status_idx  on orders (status);

-- 쿠폰 ---------------------------------------------------------------
create table if not exists coupons (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  kind        text not null default 'percent' check (kind in ('percent', 'amount')),
  value       int not null,                    -- percent면 %, amount면 원
  course_id   uuid references courses(id) on delete cascade,  -- null이면 전 강좌
  max_uses    int,                             -- null이면 무제한
  used_count  int not null default 0,
  expires_at  date,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ════════════════════════════════════════════════════════════════════
--  5. 학습 기록
-- ════════════════════════════════════════════════════════════════════

-- 시청 기록 ----------------------------------------------------------
create table if not exists progress (
  id                uuid primary key default gen_random_uuid(),
  student_id        uuid not null references students(id) on delete cascade,
  lecture_id        uuid not null references lectures(id) on delete cascade,
  watched_sec       int not null default 0,   -- 실제 재생된 시간 누적 (건너뛴 구간 제외)
  last_position_sec int not null default 0,   -- 이어보기 지점
  first_viewed_at   timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (student_id, lecture_id)
);

-- 퀴즈 ---------------------------------------------------------------
create table if not exists quizzes (
  id          uuid primary key default gen_random_uuid(),
  lecture_id  uuid not null references lectures(id) on delete cascade,
  title       text not null default '확인 문제',
  pass_score  int not null default 60,         -- 통과 기준 (%)
  created_at  timestamptz not null default now(),
  unique (lecture_id)
);

create table if not exists quiz_questions (
  id          uuid primary key default gen_random_uuid(),
  quiz_id     uuid not null references quizzes(id) on delete cascade,
  seq         int not null default 1,
  body        text not null,
  choices     jsonb not null default '[]'::jsonb,
  answer      int not null default 0,               -- choices의 인덱스 (0부터)
  explanation text,
  created_at  timestamptz not null default now()
);

create table if not exists quiz_attempts (
  id           uuid primary key default gen_random_uuid(),
  quiz_id      uuid not null references quizzes(id) on delete cascade,
  student_id   uuid not null references students(id) on delete cascade,
  answers      jsonb not null default '[]'::jsonb,
  score        int not null default 0,          -- 0~100
  passed       boolean not null default false,
  submitted_at timestamptz not null default now()
);
create index if not exists quiz_attempts_student_idx on quiz_attempts (student_id, quiz_id);

-- ════════════════════════════════════════════════════════════════════
--  6. 소통
-- ════════════════════════════════════════════════════════════════════

create table if not exists notices (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  body        text not null,
  course_id   uuid references courses(id) on delete cascade,  -- null이면 전체 공지
  pinned      boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists questions (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references students(id) on delete cascade,
  lecture_id  uuid references lectures(id) on delete set null,
  body        text not null,
  answer      text,
  answered_at timestamptz,
  created_at  timestamptz not null default now()
);
-- 회차별 댓글처럼 보이는 질문판. at_sec 는 영상의 어느 지점인지(초), is_private 면 본인과 선생님만 봅니다.
alter table questions add column if not exists at_sec     integer;
alter table questions add column if not exists is_private boolean not null default false;
create index if not exists questions_student_idx on questions (student_id);
create index if not exists questions_lecture_idx on questions (lecture_id);

-- ════════════════════════════════════════════════════════════════════
--  7. 인덱스 · 보안
-- ════════════════════════════════════════════════════════════════════

create index if not exists assignments_student_idx on assignments (student_id);
create index if not exists progress_student_idx    on progress (student_id);
create index if not exists progress_lecture_idx    on progress (lecture_id);
create index if not exists lectures_course_idx     on lectures (course_id);
create index if not exists enrollments_student_idx on enrollments (student_id);

-- 접근은 전부 서버(service role)를 통해서만 이뤄집니다.
-- RLS를 켜두고 정책을 만들지 않으면 브라우저에서는 직접 읽을 수 없습니다.
alter table students       enable row level security;
alter table courses        enable row level security;
alter table lectures       enable row level security;
alter table materials      enable row level security;
alter table assignments    enable row level security;
alter table enrollments    enable row level security;
alter table orders         enable row level security;
alter table coupons        enable row level security;
alter table progress       enable row level security;
alter table quizzes        enable row level security;
alter table quiz_questions enable row level security;
alter table quiz_attempts  enable row level security;
alter table notices        enable row level security;
alter table questions      enable row level security;
