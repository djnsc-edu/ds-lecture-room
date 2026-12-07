-- 도성학원 강의실 · 데이터베이스 스키마
-- Supabase 대시보드 > SQL Editor 에 통째로 붙여넣고 실행하세요.
-- 여러 번 실행해도 안전합니다 (if not exists / add column if not exists).
-- 결제 기능은 2026-09 에 걷어냈습니다. 예전 DB 에 orders / coupons 테이블과 courses.price 같은 칼럼이
-- 남아 있어도 동작에는 지장이 없습니다. 지우려면: drop table if exists orders, coupons;

create extension if not exists "pgcrypto";

-- ════════════════════════════════════════════════════════════════════
--  1. 사람
-- ════════════════════════════════════════════════════════════════════

-- 선생님 -------------------------------------------------------------
-- 원장(owner)은 전부, 선생님(teacher)은 자기 강좌만 봅니다. 비밀번호는 scrypt 해시.
create table if not exists teachers (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  login_id      text not null unique,
  password_hash text not null,
  role          text not null default 'teacher' check (role in ('owner', 'teacher')),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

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

-- 학부모 안내에 필요한 최소 정보.
alter table students add column if not exists phone        text;
alter table students add column if not exists parent_phone text;
-- 공개 온라인 플랫폼 (2026-12). Google 로그인 이메일 연결 + 학생 유형. 공유 DB라 추가만 한다.
alter table students add column if not exists email        text;     -- Google 로그인 연결 이메일 (한 학생당 하나)
alter table students add column if not exists student_type text not null default 'live';  -- 'live'(현강) | 'online'(온라인 전용)
create unique index if not exists students_email_idx on students (email) where email is not null;

-- ════════════════════════════════════════════════════════════════════
--  2. 강좌 · 강의
-- ════════════════════════════════════════════════════════════════════

-- 강좌: 회차를 묶는 단위. 선생님이 학생에게 강좌 단위로 열어 줍니다 ------
create table if not exists courses (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,          -- /courses/{slug}
  title         text not null,
  subject       text,                          -- 수학, 과학 …
  grade         text,                          -- 고1, 고2 …
  summary       text,                          -- 목록 카드의 한 줄
  description   text,                          -- 상세 설명 (줄바꿈 유지)
  period_days   int  not null default 90,      -- 수강을 열어 준 뒤 볼 수 있는 일수
  capacity      int,                           -- 정원. null이면 무제한
  is_published  boolean not null default false,
  created_at    timestamptz not null default now()
);
alter table courses add column if not exists teacher_id uuid references teachers(id) on delete set null;  -- 담당 선생님
-- 강좌표(카탈로그) 정보 — 표시용. 결제 기능은 없으며 수강료는 안내만.
alter table courses add column if not exists is_archived       boolean not null default false;  -- 지난 강좌(녹화만)
alter table courses add column if not exists code              text;     -- M1-1, HS2-1, CSAT-2 …
alter table courses add column if not exists track             text;     -- 기본·심화·경시·수능·논술·면접
alter table courses add column if not exists category          text;     -- 중등·고등·경시 전문대비·수능 실전·수리논술·구술면접
alter table courses add column if not exists curriculum        text;     -- 다루는 단원
alter table courses add column if not exists prerequisite      text;     -- 선수 과정
alter table courses add column if not exists hours_per_session numeric;
alter table courses add column if not exists sessions_per_week int;
alter table courses add column if not exists total_hours       numeric;
alter table courses add column if not exists tuition           int;      -- 수강료 안내(원)
alter table courses add column if not exists tuition_discount  int;      -- 할인가 안내(원)
alter table courses add column if not exists sort_order        int not null default 0;
-- 현장 강의 시간표
alter table courses add column if not exists days       text;   -- "월,수"
alter table courses add column if not exists time_text  text;   -- "19:00~22:00"
alter table courses add column if not exists start_date date;   -- 개강일
alter table courses add column if not exists room       text;   -- 강의실
-- 온라인 판매(수강신청·결제)용 금액. 안내용 tuition/tuition_discount 와 섞지 말 것 — 이쪽이 실제 결제 금액.
alter table courses add column if not exists price      int not null default 0;  -- 정가(원)
alter table courses add column if not exists sale_price int;                     -- 할인가. 없으면 정가로 판매
alter table courses add column if not exists is_free    boolean not null default false;  -- 기존 수강생용 무료 강좌
-- 공개 온라인 강의 플랫폼 (2026-12). ds-admin 과 공유하는 DB라 컬럼은 추가만 한다.
alter table courses add column if not exists is_public    boolean not null default false;  -- 공개 메인·공개 상세에 노출
alter table courses add column if not exists accent_color text;                             -- 강좌 포인트 색 (#RRGGBB). null 이면 브랜드색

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
-- 영상 썸네일 (2026-12). 공유 DB라 추가만. thumbnail_url 은 외부 URL(YouTube/Vimeo) 또는 /api/thumb/<id>.
alter table lectures add column if not exists thumbnail_url  text;
alter table lectures add column if not exists thumbnail_path text;  -- 직접 올린 썸네일의 버킷 경로

-- 수업 자료 (PDF·링크) ------------------------------------------------
create table if not exists materials (
  id          uuid primary key default gen_random_uuid(),
  lecture_id  uuid references lectures(id) on delete cascade,
  course_id   uuid references courses(id) on delete cascade,
  title       text not null,
  url         text not null,
  kind        text not null default 'pdf' check (kind in ('pdf', 'link', 'file')),
  created_at  timestamptz not null default now()
);
-- 올린 파일 (Supabase Storage 의 비공개 버킷 materials). 외부 링크 자료는 storage_path 가 null.
alter table materials add column if not exists storage_path text;
alter table materials add column if not exists size_bytes   int;
alter table materials add column if not exists section      text;   -- 자료실 구역 (강좌 공통 자료용)
-- 예전 DB 의 kind 제약을 file 까지 허용하도록 갈아 끼웁니다.
alter table materials drop constraint if exists materials_kind_check;
alter table materials add constraint materials_kind_check check (kind in ('pdf', 'link', 'file'));

-- ════════════════════════════════════════════════════════════════════
--  3. 수강 자격
-- ════════════════════════════════════════════════════════════════════

-- 배정: 어떤 학생이 어떤 강의를 볼 수 있는가 ---------------------------
-- 1:1 과외용 개별 배정. 강좌 수강이 생기면 여기에도 자동으로 채워집니다.
create table if not exists assignments (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references students(id) on delete cascade,
  lecture_id  uuid not null references lectures(id) on delete cascade,
  due_date    date,                           -- 시청 기한 (없으면 무제한)
  created_at  timestamptz not null default now(),
  unique (student_id, lecture_id)
);
alter table assignments add column if not exists source text not null default 'manual';

-- 수강: 강좌 단위. 선생님이 /admin/students 에서 열어 주거나, 학생이 결제하면 생깁니다. ---
create table if not exists enrollments (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references students(id) on delete cascade,
  course_id   uuid not null references courses(id) on delete cascade,
  source      text not null default 'manual',  -- 'manual' | 'payment'
  status      text not null default 'active'  check (status in ('active', 'canceled', 'expired')),
  started_at  timestamptz not null default now(),
  expires_at  timestamptz,                     -- null이면 무기한
  created_at  timestamptz not null default now(),
  unique (student_id, course_id)
);
alter table enrollments add column if not exists order_id uuid;  -- 결제로 생긴 수강이면 주문 추적

-- ════════════════════════════════════════════════════════════════════
--  4. 결제 (2026-12 수강신청·결제 복원 — 포트원 V2)
-- ════════════════════════════════════════════════════════════════════

-- 주문: 학생이 강좌를 수강신청하면 pending 으로 생기고, 결제가 확인되면 paid 가 됩니다.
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

-- 쿠폰: 결제 금액을 서버가 다시 계산할 때만 적용됩니다.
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
--  6-2. 수업 일정 · 출석 · 과제 · 성적  (2026-09 LMS 확장)
-- ════════════════════════════════════════════════════════════════════

-- 수업 일정: 현장 수업 한 번 = 한 행. 출석은 여기에 붙습니다.
create table if not exists sessions (
  id           uuid primary key default gen_random_uuid(),
  course_id    uuid not null references courses(id) on delete cascade,
  session_no   int  not null default 1,
  session_date date not null,
  start_time   text,                                 -- "19:00"
  end_time     text,                                 -- "22:00"
  room         text,
  zoom_url     text,                                 -- 온라인이면 접속 링크
  topic        text,                                 -- 그날 다룬 내용
  created_at   timestamptz not null default now()
);
create index if not exists sessions_course_idx on sessions (course_id);

create table if not exists attendance (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  status     text not null default 'present' check (status in ('present', 'late', 'absent', 'excused')),
  note       text,
  marked_at  timestamptz not null default now(),
  unique (session_id, student_id)
);
create index if not exists attendance_student_idx on attendance (student_id);

-- 과제: 선생님이 내고 학생이 글·파일로 제출, 선생님이 채점
create table if not exists tasks (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references courses(id) on delete cascade,
  lecture_id  uuid references lectures(id) on delete set null,   -- 특정 회차에 딸린 과제면
  title       text not null,
  body        text,
  due_at      timestamptz,
  max_score   int not null default 100,
  allow_file  boolean not null default true,
  created_by  uuid references teachers(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists tasks_course_idx on tasks (course_id);

create table if not exists task_submissions (
  id           uuid primary key default gen_random_uuid(),
  task_id      uuid not null references tasks(id) on delete cascade,
  student_id   uuid not null references students(id) on delete cascade,
  body         text,
  storage_path text,                                 -- 비공개 버킷 안 경로 (api/submissions/[id] 로만 열림)
  file_name    text,
  size_bytes   int,
  submitted_at timestamptz not null default now(),
  score        int,
  feedback     text,
  graded_at    timestamptz,
  graded_by    uuid references teachers(id) on delete set null,
  unique (task_id, student_id)
);
create index if not exists task_submissions_student_idx on task_submissions (student_id);

-- 시험 · 성적: 학원에서 본 시험 점수를 강좌 단위로 기록
create table if not exists exams (
  id         uuid primary key default gen_random_uuid(),
  course_id  uuid not null references courses(id) on delete cascade,
  title      text not null,
  exam_date  date,
  max_score  int not null default 100,
  created_at timestamptz not null default now()
);
create index if not exists exams_course_idx on exams (course_id);

create table if not exists exam_scores (
  id         uuid primary key default gen_random_uuid(),
  exam_id    uuid not null references exams(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  score      numeric not null,
  note       text,
  updated_at timestamptz not null default now(),
  unique (exam_id, student_id)
);
create index if not exists exam_scores_student_idx on exam_scores (student_id);

-- 회차를 단원으로 묶어 보기
alter table lectures add column if not exists unit text;
-- 학부모 열람 링크용 토큰 (/report/<token>). 재발급하면 예전 링크는 죽습니다.
alter table students add column if not exists parent_token text unique;
alter table questions add column if not exists answered_by uuid references teachers(id) on delete set null;  -- 답한 선생님

-- ════════════════════════════════════════════════════════════════════
--  7. 인덱스 · 보안
-- ════════════════════════════════════════════════════════════════════

create index if not exists assignments_student_idx on assignments (student_id);
create index if not exists progress_student_idx    on progress (student_id);
create index if not exists progress_lecture_idx    on progress (lecture_id);
create index if not exists lectures_course_idx     on lectures (course_id);
create index if not exists enrollments_student_idx on enrollments (student_id);
create index if not exists enrollments_course_idx  on enrollments (course_id);
create index if not exists assignments_lecture_idx on assignments (lecture_id);
create index if not exists courses_teacher_idx     on courses (teacher_id);

-- 접근은 전부 서버(service role)를 통해서만 이뤄집니다.
-- RLS를 켜두고 정책을 만들지 않으면 브라우저에서는 직접 읽을 수 없습니다.
alter table teachers       enable row level security;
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
alter table sessions         enable row level security;
alter table attendance       enable row level security;
alter table tasks            enable row level security;
alter table task_submissions enable row level security;
alter table exams            enable row level security;
alter table exam_scores      enable row level security;

-- ════════════════════════════════════════════════════════════════════
--  7. 커뮤니티 (학생 자유게시판)
-- ════════════════════════════════════════════════════════════════════

create table if not exists posts (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references students(id) on delete cascade,
  title       text not null,
  body        text not null,
  pinned      boolean not null default false,  -- 상단 고정(관리자 moderation 용, 기본 꺼짐)
  created_at  timestamptz not null default now()
);
create index if not exists posts_created_idx on posts (created_at);

create table if not exists post_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references posts(id) on delete cascade,
  student_id  uuid not null references students(id) on delete cascade,
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists post_comments_post_idx on post_comments (post_id);

alter table posts         enable row level security;
alter table post_comments enable row level security;
