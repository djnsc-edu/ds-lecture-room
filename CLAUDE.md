# 도성학원 강의실 (ds-lecture-room)

수강생이 들어와서 수업 녹화본을 보는 사이트.
Next.js 16 (App Router) + Supabase(Postgres) + Vimeo/YouTube 임베드.

---

## 이 프로젝트가 무엇인지

- **운영자**: 원장 구경호 선생님 + 선생님 몇 분 — 도성학원(서울 서초·반포). 원장은 전체를, 선생님은 자기 강좌만 관리한다 (2026-09 결정)
- **대상**: 서초·반포 **소수정예** 수강생. 복습용으로 시작했지만 2026-12 부터 **공개 온라인 강의 플랫폼**으로 확장 중이다 (공개 메인·강좌 상세, Google 로그인, 수강신청·포트원 결제 복원)
- **영상**: 50분짜리 수업 녹화본. 주 단위로 쌓임
- **가장 중요한 기능**: 학생별 시청 기록 → 학부모 카카오톡 상담에 그대로 사용

이 사이트의 존재 이유는 "영상을 보여주는 것"이 아니라 **"누가 봤는지 선생님이 아는 것"**이다.
퀴즈·공지·질문판이 붙었어도 이 순위는 바뀌지 않는다. 기능을 더하거나 뺄 때 이 기준으로 판단할 것.

**학생 등록은 두 길이다.** (1) **현강생(live)**: 선생님이 `/admin/students` 에서 코드를 발급하고 "수강 열기"로 강좌를 열어 주거나 `/admin/lectures` 에서 회차를 개별 배정(`assignments`)한다. (2) **온라인 전용(online)**: 학생이 Google 로그인으로 가입하고 공개 강좌를 수강신청·결제(포트원)해 스스로 연다. 유형은 `students.student_type`.

---

## 2026-12 현재 상태 (최근 변경 — 아래 "이미 내린 결정" 중 일부는 이 시점에 뒤집혔다)

복습용 내부 사이트에서 **공개 온라인 강의 플랫폼**으로 확장 중. 변경 요약:

- **공개/내 강의실 분리**: `/` 는 공개 메인(공개 강좌 `is_public` 만), 로그인 후 홈은 `/my`. 공개 강좌 상세는 비로그인도 열람(영상·자료는 잠금)
- **Google 로그인**(Supabase Auth): `/login` 주 로그인, 이름+수강코드는 `/login/code` 보조. 한 이메일=한 학생(`students.email`)
- **학생 유형** `students.student_type`: `live`(현강생, 코드로 복습) / `online`(결제 수강)
- **결제 복원**(2026-12-05): 포트원 V2 주문·쿠폰·환불·웹훅·`/signup`. 현재 키 없이 **테스트 모드**(`.env.local` 의 PortOne 키 4개 채우면 실결제)
- **영상 썸네일**: YouTube maxres→hq, Vimeo oEmbed(`lib/video.ts`). Vimeo **무료 플랜은 외부 임베드 불가**(oEmbed 403)라 지금은 YouTube로 올리고, Starter 전환 시 링크만 교체(시청 기록 유지)
- **자료 내려받기**(작업5): 올린 파일은 `Content-Disposition: attachment` 로 다운로드, 외부 링크는 새 탭. `materialAction`·`materialLinkProps`(`lib/config.ts`)
- **커뮤니티 자유게시판**(작업6): `/community`·`/community/[id]`, `posts`·`post_comments`. 로그인 학생 전용, 이름은 `maskName` 으로 가림, 본인·관리자만 삭제
- **운영 DB = Supabase**(Sydney). 로컬 파일 모드는 개발 전용. 스키마 적용은 `node scripts/apply-schema.mjs`
- **DB 를 `ds-admin`(학원 관리 시스템)과 공유**한다 → 기존 칼럼을 **삭제·개명하지 말고 "추가만"** 할 것. 스키마 바꾸면 Supabase용 `schema.sql` 과 로컬 `lib/localdb.ts` 양쪽을 맞춘다
- **배포 = Google Cloud Run**(서울, 프로젝트 `hancom-academy-ccfef`), 도메인 `class.djnsc.com`(www 는 별도 홈페이지). `scripts/deploy.sh` + standalone `Dockerfile`. `NEXT_PUBLIC_*` 는 빌드 시점 `--build-arg` 로 인라인
- **폰트 = Pretendard** 전체(숫자·코드는 IBM Plex Mono)
- 관리자 로그인 `/admin/login`: 원장 계정 `djnsc`, 또는 아이디 없이 `ADMIN_PASSWORD`(마스터 세션)

---

## 이미 내린 결정 (되돌리려면 이유부터 확인)

| 결정 | 이유 |
|---|---|
| 영상 스트리밍을 직접 구축하지 않음 | 20명 규모에선 자체 서버(월 1~3만원)가 관리형(월 5천원~1.7만원)보다 오히려 비쌈. 장애 당직 부담이 결정적 |
| 최종적으로 Vimeo Starter, **지금은 YouTube 일부공개** | 무료로 2~3주 검증 후 전환. 전환 시 관리자 화면에서 링크만 교체하며 시청 기록은 유지됨 |
| 기성 오픈소스 LMS(Moodle·Open edX 등) 안 씀 | 한국 결제·본인인증·학부모 계정 개념이 없어 결국 개발이 필요한데, 남의 코드베이스 수정이 자체 코드보다 어려움 |
| 반 단위가 아니라 **학생별 개별 배정** + 강좌 수강 | 소수정예라 반 개념이 없음. `assignments`가 학생↔강의를 직접 연결하고, `enrollments`(강좌 결제)가 그 위에 얹힘 |
| 이메일 회원가입이 아니라 **이름 + 6자리 코드** | 중고등학생 진입 마찰 최소화. 코드는 선생님이 `/admin/students` 에서 발급한다. **→ 2026-12: Google 로그인·자가가입(`/signup`)이 복원돼 온라인 전용 학생은 스스로 가입한다. 코드 로그인은 `/login/code` 보조로 유지** |
| DRM 없이 **오버레이 워터마크만** | 파는 상품이라도 20명 규모에선 유출 리스크가 낮음. burn-in은 학생 수만큼 인코딩해야 해서 과잉 |
| **오픈소스 LMS 를 쓰지 않고 그 기능을 직접 구현** (2026-09-23) | 원장이 "확장성 + 소스 비공개"를 조건으로 걸었다. Frappe·Open edX·Canvas 는 AGPL 이라 서비스하면 소스 공개 의무가 생기고, OpenOLAT(Apache) 는 Java 서버 운영이 필요하다. 그래서 학원에 필요한 기능(수업 일정·출석, 과제 제출·채점, 시험 성적, 학부모 열람 링크, CSV, 일괄 등록)을 이 코드베이스에 직접 넣었다. 코드는 전부 우리 것이라 라이선스 의무가 없다 |
| 학생 화면에 **진도·시청 완료를 보여 주지 않음** (2026-09-23) | 아직 복습용 사이트. 기록은 그대로 쌓이고(`progress`), 선생님만 `/admin/progress`에서 본다. 학생 강의실은 수강 중인 강좌 카드만, 강좌 탭은 강좌표(카탈로그) + 현강 시간표 |
| ~~**결제 기능을 걷어냄**~~ (2026-09-21) → **복원됨 (2026-12-05)** | 2026-09 엔 복습용이라 걷어냈으나, 공개 플랫폼 전환으로 되살렸다. 포트원 V2 주문·쿠폰·환불·웹훅·`/signup` 동작(현재 테스트 모드). 백업은 `.backup/2026-09-21-before-payment-removal/` |
| Supabase 키가 없으면 **로컬 파일 DB로 자동 전환** | 키 없이도 `npm run dev` 로 전체 흐름을 눌러볼 수 있게. 애플리케이션 코드는 한 줄도 분기하지 않는다 |
| 강좌 검색은 **코드에서 거른다**, 검색엔진을 붙이지 않음 (2026-09-28) | 강좌가 수십 개라 강좌 탭이 이미 전부 읽어 온다. Meilisearch·Typesense 같은 별도 서버는 관리 대상이 하나 늘고(자체 서버를 두지 않기로 한 결정과 충돌) 로컬 폴백이 흉내 낼 수 없다. `lib/search.ts` 가 띄어쓰기 무시·초성 검색까지 해서 체감 품질은 충분하다. 강좌가 수백 개가 되면 그때 Postgres 전문검색(`tsvector`)부터 |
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
3. `enrollments` 유효한 수강 — 선생님이 강좌 단위로 열어 줬고 기간이 남음

이걸 **재생 페이지**(`lecture/[id]/page.tsx`)와 **진도 저장 API**가 각각 부른다.
페이지를 우회한 직접 호출을 막으려면 두 곳 모두에서 확인해야 한다.
수강 기간이 끝나면 수강으로 생긴 배정이 남아 있어도 막는다 — 수강 기간이 우선이다.

### 3. 강좌 수강은 배정 위에 얹힌 편의 기능이다

- `grantEnrollment`(`lib/enroll.ts`)가 수강을 열면 `syncEnrollmentAssignments` 가 그 강좌의 전 회차를 `source='enrollment'` 로 배정한다. 관리자 매트릭스가 `assignments` 기준이라서다
- 수강을 취소하면 `'enrollment'` 배정만 걷히고, 회차별 `'manual'` 배정은 남는다
- 결제 로직(주문·쿠폰·PG 대조·웹훅)은 걷어냈다. 되살릴 때는 백업 폴더의 `lib/payments.ts`, `lib/enroll.ts`(quote·fulfillOrder), `api/payments/*`, `checkout/*` 를 참고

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

### 7. 관리자는 두 등급 — 원장은 전부, 선생님은 자기 강좌만

- 계정은 `teachers` 표. `role`이 `owner`면 전부, `teacher`면 `courses.teacher_id`가 자기인 강좌와 그 회차·학생·질문·공지만 본다
- 범위 판단은 `lib/teacher.ts`의 `adminScope` 한 곳. **관리자 화면(거르기)과 서버 액션(거부) 양쪽에서** 부른다. 화면만 가리고 액션을 안 막으면 폼 위조로 뚫린다
- 학생은 "자기 강좌 학생 + 아직 아무 강좌·회차에도 안 들어간 학생"이 보인다(`visibleStudentIds`). 새로 등록한 학생을 자기 강좌에 넣어야 하기 때문
- 강좌 없는 회차, 전체 공지, 회차 없는 일반 질문은 **원장만** 본다
- 선생님도 **학원 전체 개설 강좌 목록**은 본다(`/admin/courses` 아래쪽, 읽기 전용). 고치는 건 자기 강좌만
- `.env`의 `ADMIN_PASSWORD`는 아이디 없이 들어오는 **마스터 원장 세션**(sid `master`). 계정을 잠갔을 때의 비상구이며, 이 세션으로 답한 질문은 `answered_by`가 null
- 비밀번호는 `node:crypto` scrypt 해시. 평문 저장 금지

### 8. 올린 자료는 비공개 버킷에 두고, `api/files/[id]` 만이 문이다

- 파일은 Supabase Storage 의 **비공개** 버킷 `materials` 에 있다. 공개 URL 이 없으므로 주소가 새어도 열리지 않는다
- 학생이 자료를 누르면 `api/files/[id]` 가 회차 자료는 `checkAccess`, 강좌 자료는 유효한 수강으로 자격을 보고, 통과하면 **5분짜리 서명 주소**로 보낸다. 관리자 세션은 항상 통과
- 업로드는 관리자 서버 액션(`addMaterial`)이 받는다. 확장자 허용 목록과 20MB 상한은 `lib/storage.ts` 에, 서버 액션 본문 한도(22MB)는 `next.config.mjs` 에 있다. 둘을 같이 고칠 것
- 외부 링크 자료(`storage_path` 가 null)는 예전처럼 그대로 연다. 학생 화면은 `materialHref` 하나로 두 경우를 구분한다
- 로컬 모드에서는 `.data/files/` 에 저장하고 같은 API 가 파일을 직접 흘려 준다. 애플리케이션 코드는 분기하지 않는다

### 9. 수업 일정·출석·과제·성적은 강좌 단위이고, 학부모 열람은 토큰 링크다

- `sessions`(수업 한 번) 아래 `attendance`(학생별 출석). 출석 표의 행은 `courseRoster`(활성 수강생)로 정한다. 강좌의 요일·시간이 있으면 `generateSessions` 가 N주치 수업을 한 번에 만든다
- `tasks`(과제) 아래 `task_submissions`(학생당 한 행, `unique(task_id, student_id)`). 채점(`graded_at`)되기 전까지는 다시 제출해 덮어쓰고, 채점되면 잠긴다. 점수를 비우고 저장하면 채점 취소. 제출 파일은 자료와 같은 비공개 버킷의 `submissions/…` 경로이고 `api/submissions/[id]` 가 본인·담당 선생님만 연다
- `exams` 아래 `exam_scores`(학생당 한 행). 확인 문제 결과는 `quiz_attempts` 의 최고점을 보여 준다
- 한 학생의 출석·시청·시험·과제·퀴즈를 모으는 곳은 `lib/lms.ts`의 `studentReport` 하나. 학생 성적표(`/grades`)와 학부모 열람(`/report/[token]`)이 같이 쓴다. **학생에게는 시청률을 숨기고 학부모에게는 보여 준다** — 학부모 보고가 이 사이트의 목적이므로
- 학부모 열람 링크는 `students.parent_token`(20자, 추측 불가). 로그인 없이 열리므로 재발급하면 예전 링크가 죽는다. 카톡 문구(`KakaoPanel`)가 발급된 링크를 자동으로 붙인다
- CSV 는 `api/export` 하나가 `type=progress|attendance|scores|students` 로 만든다. 관리자만, 자기 범위만, UTF-8 BOM
- **관리자 화면은 표 전체를 읽지 않는다.** PostgREST 는 한 번에 1,000행이 상한이다. 학생 × 회차 표(`progress`·`assignments`)는 반드시 회차 id 로 좁혀서 `pageAll` 로 읽고, 강좌 현황의 시청률은 강좌별 최근 4회차만 계산한다. 새 관리자 화면을 만들 때 `select("*")` 를 통째로 쓰지 말 것

### 10. 질문판은 회차별 댓글처럼 보이지만, 공개 범위는 서버가 정한다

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
    catalog.ts       강좌표 표시 규칙 — 분류 순서·안내문, 요일/시간 표기, 분류별 묶기
    search.ts        강좌 검색 규칙 — 띄어쓰기 무시, 낱말 AND, 초성 검색, 강조 구간. 검색엔진 없음
    lms.ts           출석·과제·성적 공통 — studentReport(학생 종합), courseRoster, 과제 상태, 학부모 토큰
    supabase.ts      DB 클라이언트(서버 전용) + 타입. 키 없으면 localdb로 대체
    localdb.ts       Supabase 없이 돌릴 때 쓰는 파일 저장소 (개발 전용)
    session.ts       HMAC 서명 쿠키. seal/unseal, setSession/getSession/clearSession
    student.ts       currentStudent / requireStudent
    teacher.ts       currentAdmin / requireAdmin / requireOwner, adminScope(권한 범위), 비밀번호 해시
    access.ts        checkAccess — 시청 자격 판단의 단일 출처 + 배정 동기화
    enroll.ts        강좌 단위 수강 개설(grantEnrollment)/취소
    storage.ts       수업 자료 파일 저장(putFile/removeFile/openFile). Supabase Storage, 키 없으면 .data/files/
  app/
    SiteHeader.tsx   학생 화면 공통 머리말
    login/           학생 로그인 (이름 + 코드)
    CourseCard.tsx   수강 중인 강좌 카드 (강의실·강좌 탭 공용, 진도 없음)
    page.tsx         학생 강의실: 수업 일정·과제·최근 성적 요약(누르면 /assignments#task-…, /grades#course-… 로) + 수강 중인 강좌 카드
    courses/         강좌 탭: 검색창 → 내 강좌 → 현강 시간표(요일 그리드) → 강좌표(분류별) → 지난 강좌. 상세는 수업 일정·과제·단원별 회차 + 강좌표 정보
      CatalogSearch.tsx  검색창 + 강좌표 목록(클라이언트). 검색 중엔 내 강좌·시간표를 감추고 맞는 강좌만. ?q= 동기화
    assignments/     내 과제 — 강좌별 과제 목록, 글·파일 제출, 채점 결과
    grades/          내 성적표 — 출석·시험·과제·확인 문제 (시청률 없음)
    report/[token]/  학부모 열람 — 로그인 없이 토큰 링크로. 출석·시청률·시험·과제·퀴즈
    courses/[slug]/files/  강좌 자료실 — 공통 자료를 구역별로, 회차 자료를 회차별로 (Piazza Resources 본뜸)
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
      files/[id]/    올린 자료 내려받기 — 자격 확인 후 서명 주소로 보냄
      submissions/[id]/  제출한 과제 파일 — 본인·담당 선생님만
      export/        CSV 내보내기 (progress·attendance·scores·students) — 관리자, 자기 범위만
    admin/
      page.tsx       강좌 현황 (강좌별 담당·회차·수강생·평균 시청률·덜 본 학생·질문 대기)
      progress/      시청 현황 — 학생 × 회차 매트릭스 + 학부모 안내 문구. ?course= 로 강좌별
      KakaoPanel.tsx 학부모 안내 문구 생성 (클라이언트)
      courses/       강좌 등록·수정·공통 자료
      lectures/      영상 등록·링크 교체·배정·자료·퀴즈 출제
      students/      학생 등록(한 명·엑셀 붙여넣기 일괄)·코드 재발급·수강 열기/취소·학부모 열람 링크
      sessions/      수업 일정·출석 — 강좌별. 수업 추가, 요일대로 N주 생성, 출석 체크
      tasks/         과제 출제·제출물 확인·채점
      exams/         시험 점수 입력·확인 문제 결과
      CoursePicker.tsx  수업·과제·성적·영상 화면의 강좌 고르기 (?course=)
      teachers/      선생님 계정 (원장만)
      Nav.tsx        관리자 머리말 — 들어온 사람 이름·등급, 원장에게만 "선생님" 탭
      notices/       공지 작성
      qna/           질문 답변
      actions.ts     관리자 서버 액션 전부
supabase/schema.sql  DB 스키마 (여러 번 실행해도 안전)
scripts/seed.mjs     로컬 데모 데이터
scripts/seed-catalog.mjs  수학 강좌표 38개를 DB 에 넣음(slug 기준 upsert). 원장이 준 표가 원본
scripts/seed-teachers.mjs 테스트용 선생님 계정 (Supabase)
```

디자인 토큰은 `src/app/globals.css` 상단 `:root`에 모여 있다. 로고(`public/logo-src.png`, CA 마크)의 진홍 `#9e1e32` 이 `--accent`,
그보다 어두운 진홍이 `--board`(머리말 활성 탭·강좌 카드 배경), 로고의 슬레이트 `#788095` 이 `--slate`("기록 없음" 같은 중립 상태).
빨강이 브랜드색이 됐으므로 **"미시청/없음" 상태는 `--slate`, 오류·위험은 `--mark`** 로 구분한다 — 둘을 섞지 말 것.
다크 모드는 `prefers-color-scheme` 블록에서 토큰만 재정의한다. 새 화면을 만들 때 색을 새로 뽑지 말고 이 토큰을 쓸 것.
로고는 `public/logo.png`(전체, 로그인 화면), `public/logo-mark.png`(CA 마크만, 머리말), `src/app/icon.png`(파비콘)이며 모두 `logo-src.png` 에서 잘라 만든다.

---

## 데이터 모델

```
teachers       id, name, login_id(unique), password_hash(scrypt), role('owner'|'teacher'), active
students       id, name, phone, phone_last4, parent_phone, access_code(6자리, unique), active, note, parent_token(학부모 링크)
courses        id, slug, title, subject, grade, summary, description,
               period_days, is_published, is_archived(지난 강좌), teacher_id(담당, null 이면 원장만),
               강좌표: code(M1-1), track(기본·심화·경시·수능·논술·면접), category(중등·고등·…), curriculum, prerequisite,
                      hours_per_session, sessions_per_week, total_hours, capacity, tuition, tuition_discount(안내용), sort_order
               현강 시간표: days("월,수"), time_text("19:00~22:00"), start_date, room
lectures       id, lesson_no, title, lesson_date, unit(단원), source('vimeo'|'youtube'),
               vimeo_id, duration_sec, course_id, is_preview, summary
materials      lecture_id | course_id, title, url(외부 링크), kind('pdf'|'link'|'file'),
               storage_path(버킷 경로, null 이면 링크), size_bytes, section(자료실 구역, 강좌 자료만)
assignments    student_id, lecture_id, due_date, source('manual'|'enrollment')
enrollments    student_id, course_id, source('manual'), status, started_at, expires_at
progress       student_id, lecture_id, watched_sec, last_position_sec, updated_at
quizzes        lecture_id(unique), title, pass_score
quiz_questions quiz_id, seq, body, choices(jsonb), answer(인덱스), explanation
quiz_attempts  quiz_id, student_id, answers, score, passed, submitted_at
notices        title, body, course_id(null=전체), pinned
questions      student_id, lecture_id, body, at_sec(영상 시점, 초), is_private, answer, answered_at, answered_by(선생님)
sessions       course_id, session_no, session_date, start_time, end_time, room, zoom_url, topic
attendance     session_id, student_id, status('present'|'late'|'absent'|'excused'), note   unique(session, student)
tasks          course_id, lecture_id, title, body, due_at, max_score, allow_file, created_by
task_submissions task_id, student_id, body, storage_path, file_name, size_bytes, submitted_at,
               score, feedback, graded_at, graded_by   unique(task, student)
exams          course_id, title, exam_date, max_score
exam_scores    exam_id, student_id, score, note   unique(exam, student)
```

- `courses.tuition`·`tuition_discount` 는 **안내용**이다. 결제 기능은 없다. 되살리더라도 이 칼럼을 결제 금액으로 쓰지 말고 서버 계산을 따로 둘 것
- `vimeo_id` 칼럼은 이름과 달리 **YouTube ID도 담는다** (`source`로 구분). 이름을 바꾸려면 마이그레이션 필요
- `progress`는 `lecture_id`에 붙어 있어서, 영상 링크를 갈아끼워도 기록이 유지된다 — YouTube→Vimeo 전환의 근거
- `assignments.source` 가 `'enrollment'` 인 행은 수강 취소 시 자동으로 걷힌다. `'manual'` 은 남는다
- 관리자 시청 현황 매트릭스(`/admin/progress`)는 `assignments` 를 기준으로 그린다. 그래서 강좌를 열어 준 학생도 그 시점에 전 회차가 배정된다(`syncEnrollmentAssignments`)
- 운영 DB(Supabase)에는 결제 시절의 `orders`·`coupons` 테이블과 `courses.price` 등이 남아 있을 수 있다. 코드는 더 이상 읽지 않으며, 지워도 된다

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
ADMIN_PASSWORD                    # 원장 마스터 비밀번호 (아이디 없이 로그인). 평소엔 /admin/teachers 계정을 쓴다
NEXT_PUBLIC_ACADEMY_NAME=도성학원
```

---

## 아직 없는 것 (필요해지면 그때)

- ~~결제·판매용 강좌~~ — **2026-12-05 복원됨**(테스트 모드). 백업 폴더(`.backup/2026-09-21-before-payment-removal/`)에 원본 포트원 V2 코드
- **알림** — 과제·공지가 올라와도 학생에게 카톡·문자가 가지 않는다. 알림톡 같은 외부 서비스를 붙여야 한다
- **수료증** — Frappe 처럼 자동 발급은 없다. 필요하면 성적표를 PDF 로 찍는 정도로 시작
- **분원(여러 지점)** — 학원 하나가 전제다. 지점이 생기면 모든 표에 소속 지점 칼럼을 넣어야 한다
- **수료증 발급** — 시청 완료 배지로 갈음하고 있다
- **라이브 수업** — Zoom 링크를 수강권으로 통제하는 방식으로 시작하면 된다
- **학부모 계정** — 지금은 선생님이 카톡 문구를 복사해 보내는 방식이 더 빠르다

## 하지 말 것

- 시청 시간 계산을 "재생 위치" 기준으로 바꾸기 (스킵으로 100% 만들 수 있게 됨)
- `lib/supabase.ts`를 클라이언트 컴포넌트에서 import
- 학생에게 이메일 회원가입 요구하기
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
