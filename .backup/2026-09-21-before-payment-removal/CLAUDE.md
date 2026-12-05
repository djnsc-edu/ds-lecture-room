# 도성학원 강의실 (ds-lecture-room)

수강생이 들어와서 수업 녹화본을 보는 사이트.
Next.js 16 (App Router) + Supabase(Postgres) + Vimeo/YouTube 임베드 + 포트원 결제.

---

## 이 프로젝트가 무엇인지

- **운영자**: 구경호 선생님 — 도성학원(대전), 1:1 개인과외 방식
- **대상**: 기존 수강생 약 20명 + 강좌를 결제하고 들어오는 신규 수강생
- **영상**: 50분짜리 수업 녹화본. 주 단위로 쌓임
- **가장 중요한 기능**: 학생별 시청 기록 → 학부모 카카오톡 상담에 그대로 사용

이 사이트의 존재 이유는 "영상을 보여주는 것"이 아니라 **"누가 봤는지 선생님이 아는 것"**이다.
결제·퀴즈·공지가 붙었어도 이 순위는 바뀌지 않는다. 기능을 더하거나 뺄 때 이 기준으로 판단할 것.

**기존 1:1 수강생은 결제를 거치지 않는다.** `/admin/students` 의 "결제 없이 수강 열기"로
선생님이 직접 수강을 열어 준다. 결제는 판매용 강좌를 위해 나중에 얹은 길이고,
개별 배정(`assignments`)이라는 원래 길은 그대로 살아 있다.

---

## 이미 내린 결정 (되돌리려면 이유부터 확인)

| 결정 | 이유 |
|---|---|
| 영상 스트리밍을 직접 구축하지 않음 | 20명 규모에선 자체 서버(월 1~3만원)가 관리형(월 5천원~1.7만원)보다 오히려 비쌈. 장애 당직 부담이 결정적 |
| 최종적으로 Vimeo Starter, **지금은 YouTube 일부공개** | 무료로 2~3주 검증 후 전환. 전환 시 관리자 화면에서 링크만 교체하며 시청 기록은 유지됨 |
| 기성 오픈소스 LMS(Moodle·Open edX 등) 안 씀 | 한국 결제·본인인증·학부모 계정 개념이 없어 결국 개발이 필요한데, 남의 코드베이스 수정이 자체 코드보다 어려움 |
| 반 단위가 아니라 **학생별 개별 배정** + 강좌 수강 | 1:1 과외라 반 개념이 없음. `assignments`가 학생↔강의를 직접 연결하고, `enrollments`(강좌 결제)가 그 위에 얹힘 |
| 이메일 회원가입이 아니라 **이름 + 6자리 코드** | 중고등학생 진입 마찰 최소화. 결제를 붙인 뒤에도 이 방식을 유지했다 — `/signup`은 이름·연락처만 받고 코드를 즉시 발급한다 |
| DRM 없이 **오버레이 워터마크만** | 파는 상품이라도 20명 규모에선 유출 리스크가 낮음. burn-in은 학생 수만큼 인코딩해야 해서 과잉 |
| 결제는 **포트원(PortOne) V2** | 국내 PG를 한 번에 붙일 수 있고, 기성 LMS를 들이는 것보다 이 코드에 얹는 쪽이 빠르다 |
| Supabase 키가 없으면 **로컬 파일 DB로 자동 전환** | 키 없이도 `npm run dev` 로 전체 흐름을 눌러볼 수 있게. 애플리케이션 코드는 한 줄도 분기하지 않는다 |
| 질문은 **자체 질문판**, 유튜브 댓글과 연동하지 않음 | YouTube Data API로 댓글 쓰기는 구글 OAuth가 필수라 이름+코드 로그인과 맞지 않고, 댓글 작성자를 우리 학생과 연결할 수 없어 "누가 질문했는지"를 잃는다. Vimeo 전환 시 기록도 끊긴다. 대신 `questions`를 회차별 댓글처럼 보이게 했다 (2026-09 결정) |

---

## 핵심 설계 원칙 — 건드릴 때 주의

### 1. 시청률은 "실제 재생된 시간"이다

- `Player.tsx`가 **재생 중일 때만** 1초씩 카운트해서 `pending`에 쌓고, 10초마다 delta를 POST
- `api/progress/route.ts`가 한 번에 **최대 120초(MAX_DELTA)**만 인정 — 클라이언트 위조 방지
- 스크러버를 끝으로 끌어도 시청 시간은 오르지 않는다
- 여러 번 돌려 본 기록을 지우지 않으려고 누적값에 상한을 두지 않았다
- **이 숫자를 학부모께 보고하므로 신뢰성이 핵심.** 편의를 위해 이 로직을 단순화하지 말 것

### 2. 접근 검증은 `lib/access.ts` 한 곳에서, 부르는 곳은 두 군데

`checkAccess(studentId, lecture)` 가 판단의 단일 출처다. 볼 수 있는 경우는 셋뿐이다.

1. `is_preview` 맛보기 강의 — 로그인만 했으면 누구나
2. `assignments` 개별 배정 — 선생님이 직접 배정
3. `enrollments` 유효한 수강 — 결제했거나 수동 등록됐고 기간이 남음

이걸 **재생 페이지**(`lecture/[id]/page.tsx`)와 **진도 저장 API**가 각각 부른다.
페이지를 우회한 직접 호출을 막으려면 두 곳 모두에서 확인해야 한다.
수강 기간이 끝나면 결제로 생긴 배정이 남아 있어도 막는다 — 결제 기간이 우선이다.

### 3. 결제는 브라우저 말을 믿지 않는다

- 결제창이 성공을 돌려줘도 그대로 쓰지 않는다. `/api/payments/complete` 가 **포트원 API로 직접 조회**해서 상태가 `PAID` 인지, 금액이 주문 금액과 1원까지 같은지 대조한 뒤에만 수강을 연다
- 금액은 **언제나 서버가 다시 계산한다**(`lib/enroll.ts`의 `quote`). 쿠폰 할인도 마찬가지
- `fulfillOrder` 는 **멱등**하다. 결제창 리다이렉트와 웹훅이 거의 동시에 같은 주문을 들고 오기 때문
- 학생이 창을 닫아 `complete` 가 못 불린 경우는 웹훅(`/api/payments/webhook`)이 받아 낸다. 웹훅은 Standard Webhooks 서명을 검증하고, 5분 지난 것은 버린다
- 환불은 PG 취소가 **성공한 뒤에만** DB를 바꾼다. 실패하면 우리 기록도 건드리지 않는다

### 4. 워터마크는 오버레이 방식

- 영상 파일에 새기지 않고 DOM으로 얹는다 → Vimeo·YouTube 어느 쪽이든 동일하게 동작
- 4분마다 위치 이동(한 자리를 가리고 촬영하는 것 방지), `pointer-events: none`
- 개발자도구로 지울 수 있다는 건 알고 내린 결정. 목적은 완전 차단이 아니라 **억제와 추적**

### 5. Supabase는 서버 전용 — 없으면 로컬 파일로 자동 전환

- `lib/supabase.ts`는 **service_role 키**를 쓴다. 클라이언트 컴포넌트에서 절대 import 금지
- 모든 테이블에 RLS가 켜져 있고 정책이 없다 → 브라우저에서 직접 읽을 수 없고, 서버만 통과
- 환경변수가 비어 있으면 `lib/localdb.ts`(`.data/db.json`)로 대체된다. supabase-js 쿼리 빌더 중 **이 프로젝트가 쓰는 부분만** 흉내 낸다
- 그래서 애플리케이션 코드에는 `if (로컬이면)` 같은 분기가 한 줄도 없다
- **PostgREST 임베드 문법(`lecture:lectures(*)`)을 쓰지 않는다.** 두 번 질의해서 코드에서 합친다 — 로컬 폴백이 흉내 낼 수 없기 때문
- 로컬 폴백은 개발 전용이다. dev 서버가 라우트를 여러 워커에 나눠 돌리므로, 매 질의마다 파일 mtime을 확인해 다시 읽고 임시파일+rename으로 저장한다. 그래도 동시 쓰기에는 약하니 운영에는 쓰지 말 것

### 6. 퀴즈 정답은 서버에만 있다

`QuizPanel` 에 내려보내는 데이터에 `answer` 가 없다. 채점은 `quiz-actions.ts` 가 하고,
정답과 해설은 제출한 뒤에만 응답에 실려 온다.

### 7. 질문판은 회차별 댓글처럼 보이지만, 공개 범위는 서버가 정한다

- 회차 화면의 질문은 기본 **공개**(같은 회차를 보는 학생 모두에게 보임). 학생이 `is_private`(선생님만 보기)를 켜면 본인과 선생님만 본다
- 다른 학생의 이름은 `maskName`으로 가려서 내려보낸다("김*현"). 걸러내기와 가리기는 **`lecture/[id]/page.tsx`가 서버에서** 하고, `AskBox`는 받은 것만 그린다
- `at_sec`는 학생이 질문을 남길 때 보고 있던 영상 시점. `Player`가 `player-bus.ts`의 window 이벤트로 위치를 알리고, 시점 칩을 누르면 같은 통로로 이동을 요청한다. **시청 시간 집계와는 무관**하다
- 학생은 **답변이 없는 자기 질문만** 지울 수 있다. 답변이 달린 질문은 다른 학생에게도 자료라서 남긴다

---

## 구조

```
src/
  lib/
    config.ts        학원 이름, 완료 기준(COMPLETE_THRESHOLD), 날짜·금액 포맷
    supabase.ts      DB 클라이언트(서버 전용) + 타입. 키 없으면 localdb로 대체
    localdb.ts       Supabase 없이 돌릴 때 쓰는 파일 저장소 (개발 전용)
    session.ts       HMAC 서명 쿠키. seal/unseal, setSession/getSession/clearSession
    student.ts       currentStudent / requireStudent
    access.ts        checkAccess — 시청 자격 판단의 단일 출처 + 배정 동기화
    payments.ts      포트원 V2 조회·취소·웹훅 서명. 키 없으면 테스트 모드
    enroll.ts        금액 계산(quote), 수강 개설/취소, 주문 완료(fulfillOrder)
  app/
    SiteHeader.tsx   학생 화면 공통 머리말
    login/           학생 로그인 (이름 + 코드)
    signup/          수강 신청서 → 6자리 코드 즉시 발급
    page.tsx         학생: 수강 중인 강좌 + 배정된 회차 목록
    courses/         강좌 목록 · 상세 · 수강 신청(startEnroll)
    checkout/[orderNo]/  결제 화면 + 쿠폰 + PayBox(포트원 SDK)
    orders/          학생 결제 내역
    notices/         공지
    qna/             내 질문
    lecture/[id]/
      page.tsx       재생 페이지 (checkAccess → Player·자료·퀴즈·질문)
      Player.tsx     Vimeo SDK / YouTube IFrame API 분기, 워터마크, 진도 집계
      QuizPanel.tsx  확인 문제 (채점은 서버)
      AskBox.tsx     회차별 질문판 (댓글처럼 공개, 이름은 가림) + AskForm(시점 첨부)·SeekChip(시점 이동)
      player-bus.ts  Player ↔ 질문판 사이 재생 위치·이동 요청 이벤트
    api/
      progress/      시청 기록 저장 (POST only)
      payments/complete/  결제 확인 — 포트원에 직접 대조
      payments/webhook/   포트원 웹훅 (서명 검증)
    admin/
      page.tsx       시청 현황 매트릭스 + 통계·매출 타일
      KakaoPanel.tsx 학부모 안내 문구 생성 (클라이언트)
      courses/       강좌 등록·수정·공통 자료
      lectures/      영상 등록·링크 교체·배정·자료·퀴즈 출제
      students/      학생 등록·코드 재발급·수강 열기/취소
      orders/        주문·환불·쿠폰
      notices/       공지 작성
      qna/           질문 답변
      actions.ts     관리자 서버 액션 전부
supabase/schema.sql  DB 스키마 (여러 번 실행해도 안전)
scripts/seed.mjs     로컬 데모 데이터
```

디자인 토큰은 `src/app/globals.css` 상단 `:root`에 모여 있다. 로고(`public/logo-src.png`, CA 마크)의 진홍 `#9e1e32` 이 `--accent`,
그보다 어두운 진홍이 `--board`(머리말 활성 탭·강좌 카드 배경), 로고의 슬레이트 `#788095` 이 `--slate`("기록 없음" 같은 중립 상태).
빨강이 브랜드색이 됐으므로 **"미시청/없음" 상태는 `--slate`, 오류·위험은 `--mark`** 로 구분한다 — 둘을 섞지 말 것.
다크 모드는 `prefers-color-scheme` 블록에서 토큰만 재정의한다. 새 화면을 만들 때 색을 새로 뽑지 말고 이 토큰을 쓸 것.
로고는 `public/logo.png`(전체, 로그인 화면), `public/logo-mark.png`(CA 마크만, 머리말), `src/app/icon.png`(파비콘)이며 모두 `logo-src.png` 에서 잘라 만든다.

---

## 데이터 모델

```
students       id, name, phone, phone_last4, parent_phone, access_code(6자리, unique), active, note
courses        id, slug, title, subject, grade, summary, description,
               price, sale_price, period_days, is_published, is_free
lectures       id, lesson_no, title, lesson_date, source('vimeo'|'youtube'),
               vimeo_id, duration_sec, course_id, is_preview, summary
materials      lecture_id | course_id, title, url, kind('pdf'|'link')
assignments    student_id, lecture_id, due_date, source('manual'|'enrollment')
enrollments    student_id, course_id, order_id, source, status, started_at, expires_at
orders         order_no, student_id, course_id, course_title,
               list_price, discount, amount, coupon_code, status,
               pg_provider, payment_id, pay_method, receipt_url, refund_amount, paid_at
coupons        code, kind('percent'|'amount'), value, course_id, max_uses, used_count, expires_at
progress       student_id, lecture_id, watched_sec, last_position_sec, updated_at
quizzes        lecture_id(unique), title, pass_score
quiz_questions quiz_id, seq, body, choices(jsonb), answer(인덱스), explanation
quiz_attempts  quiz_id, student_id, answers, score, passed, submitted_at
notices        title, body, course_id(null=전체), pinned
questions      student_id, lecture_id, body, at_sec(영상 시점, 초), is_private, answer, answered_at
```

- `vimeo_id` 칼럼은 이름과 달리 **YouTube ID도 담는다** (`source`로 구분). 이름을 바꾸려면 마이그레이션 필요
- `progress`는 `lecture_id`에 붙어 있어서, 영상 링크를 갈아끼워도 기록이 유지된다 — YouTube→Vimeo 전환의 근거
- `assignments.source` 가 `'enrollment'` 인 행은 수강 취소 시 자동으로 걷힌다. `'manual'` 은 남는다
- 관리자 시청 현황 매트릭스는 `assignments` 를 기준으로 그린다. 그래서 결제로 들어온 학생도 수강 개설 시점에 전 회차가 배정된다(`syncEnrollmentAssignments`)

---

## 명령어

```bash
npm install
npm run seed      # 로컬 데모 데이터 (.data/db.json). Supabase 쓸 땐 불필요
npm run dev       # http://localhost:3000 (학생) / /admin (선생님)
npm run build
npm run typecheck
```

Supabase를 쓸 거면 대시보드 > SQL Editor에 `supabase/schema.sql`을 붙여넣고 실행한다.
여러 번 실행해도 안전하게 짜여 있어서, 칼럼을 추가한 뒤 다시 돌려도 된다.

## 환경변수 (`.env.local`)

```
NEXT_PUBLIC_SUPABASE_URL          # 비우면 .data/db.json 로컬 모드
SUPABASE_SERVICE_ROLE_KEY         # 비밀. 커밋 금지
SESSION_SECRET                    # node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
ADMIN_PASSWORD                    # 선생님 로그인
NEXT_PUBLIC_ACADEMY_NAME=도성학원

NEXT_PUBLIC_PORTONE_STORE_ID      # 셋 다 채워야 실제 결제창이 뜬다
NEXT_PUBLIC_PORTONE_CHANNEL_KEY   # 하나라도 비면 테스트 결제 모드
PORTONE_V2_API_SECRET             # 비밀
PORTONE_V2_WEBHOOK_SECRET         # 비밀
```

---

## 아직 없는 것 (필요해지면 그때)

- **파일 업로드** — 자료는 지금 외부 URL(구글 드라이브·S3 등)을 붙이는 방식이다. 직접 올리려면 Supabase Storage
- **가상계좌 입금 대기 화면** — 웹훅은 처리하지만 학생 화면에 "입금 기다리는 중" 상태를 따로 보여주지 않는다
- **부분 환불** — `cancelPayment` 는 금액을 받지만 관리자 화면은 전액 환불만 부른다
- **수료증 발급** — 시청 완료 배지로 갈음하고 있다
- **라이브 수업** — Zoom 링크를 수강권으로 통제하는 방식으로 시작하면 된다
- **학부모 계정** — 지금은 선생님이 카톡 문구를 복사해 보내는 방식이 더 빠르다

## 하지 말 것

- 시청 시간 계산을 "재생 위치" 기준으로 바꾸기 (스킵으로 100% 만들 수 있게 됨)
- `lib/supabase.ts`를 클라이언트 컴포넌트에서 import
- 학생에게 이메일 회원가입 요구하기
- 결제 확인을 브라우저 응답만으로 처리하기 (반드시 서버가 PG에 되물을 것)
- `checkAccess` 를 거치지 않고 자체 판단으로 영상·자료·퀴즈를 열어 주기
- PostgREST 임베드 문법 쓰기 (로컬 폴백이 깨진다)
- `.data/db.json` 을 운영 데이터로 쓰기
- `next.config.mjs`의 `agentRules: false`를 되돌리기 — Next.js가 이 파일을 덮어쓴다

---

## 학부모 안내 문구를 손볼 때

`admin/KakaoPanel.tsx`의 `text` 템플릿이 선생님 평소 카톡 어투를 따른다. 고칠 때 유지할 것:

- 학부모를 "어머님"이라 부르고 항상 존댓말
- 문장 끝에 `^^`, `😊` 같은 표현을 자연스럽게 섞음
- 정보량이 많으면 번호(1, 2, 3)로 구조화
- 본론 전에 학부모의 수고에 공감하는 말을 먼저
- 끝은 응원·감사 인사 ("오늘도 행복한 하루 보내세요!")
- 피드백에는 구체적 수치를 명시해 근거를 제시
