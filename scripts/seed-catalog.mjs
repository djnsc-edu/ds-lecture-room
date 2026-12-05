// 수학 강좌표를 DB 에 넣습니다 (Supabase 키가 있으면 Supabase, 없으면 .data/db.json).
//   node scripts/seed-catalog.mjs
// slug(코드 소문자) 기준으로 있으면 갱신, 없으면 추가합니다. 여러 번 실행해도 안전합니다.
// 예전 데모 강좌(go2-exp-log, go1-quadratic)는 회차·수강 기록을 살린 채 H2-1, M3-1 로 바꿉니다.
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { randomUUID } from "node:crypto";

for (const line of existsSync(".env.local") ? readFileSync(".env.local", "utf8").split(/\r?\n/) : []) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}

// ── 강좌표 ─────────────────────────────────────────────────────────
// [code, track, title, grade, curriculum, prerequisite, hours/session, sessions/week, total hours, capacity, tuition, discount]
const CATALOG = [
  ["중등", [
    ["M1-1", "기본", "중1 1학기", "중1", "소인수분해 · 정수와 유리수 · 문자와 식 · 일차방정식", "배치고사", 3, 2, 24, 10, 480000, null],
    ["M1-2", "기본", "중1 2학기", "중1", "좌표평면과 그래프 · 기본도형 · 평면도형 · 입체도형 · 통계", "M1-1 수료 또는 배치고사", 3, 2, 24, 10, 480000, null],
    ["M2-1", "기본", "중2 1학기", "중2", "유리수와 순환소수 · 식의 계산 · 일차부등식 · 연립일차방정식 · 일차함수", "M1-2 수료 또는 배치고사", 3, 2, 24, 10, 480000, null],
    ["M2-2", "기본", "중2 2학기", "중2", "도형의 성질 · 도형의 닮음 · 피타고라스 정리 · 확률", "M2-1 수료 또는 배치고사", 3, 2, 24, 10, 480000, null],
    ["M3-1", "기본", "중3 1학기", "중3", "제곱근과 실수 · 다항식의 곱셈과 인수분해 · 이차방정식 · 이차함수", "M2-2 수료 또는 배치고사", 3, 2, 24, 10, 480000, null],
    ["M3-2", "기본", "중3 2학기", "중3", "삼각비 · 원의 성질 · 통계", "M3-1 수료 또는 배치고사", 3, 2, 24, 10, 480000, null],
    ["MS1-1", "심화", "중1 1학기 심화", "중1", "M1-1 범위 고난도 — 소인수분해 · 정수와 유리수 · 문자와 식 · 일차방정식 · 서술형 · 경시형", "M1-1 수료", 3.17, 1, 12.7, 10, 240000, 180000],
    ["MS1-2", "심화", "중1 2학기 심화", "중1", "M1-2 범위 고난도 — 좌표평면과 그래프 · 기본도형 · 평면도형 · 입체도형 · 통계 · 서술형 · 경시형", "M1-2 수료", 3.17, 1, 12.7, 10, 240000, 180000],
    ["MS2-1", "심화", "중2 1학기 심화", "중2", "M2-1 범위 고난도 — 유리수와 순환소수 · 식의 계산 · 일차부등식 · 연립일차방정식 · 일차함수 · 서술형 · 경시형", "M2-1 수료", 3.17, 1, 12.7, 10, 240000, 180000],
    ["MS2-2", "심화", "중2 2학기 심화", "중2", "M2-2 범위 고난도 — 도형의 성질 · 도형의 닮음 · 피타고라스 정리 · 확률 · 서술형 · 경시형", "M2-2 수료", 3.17, 1, 12.7, 10, 240000, 180000],
    ["MS3-1", "심화", "중3 1학기 심화", "중3", "M3-1 범위 고난도 — 제곱근과 실수 · 다항식의 곱셈과 인수분해 · 이차방정식 · 이차함수 · 서술형 · 경시형", "M3-1 수료", 3.17, 1, 12.7, 10, 240000, 180000],
    ["MS3-2", "심화", "중3 2학기 심화", "중3", "M3-2 범위 고난도 — 삼각비 · 원의 성질 · 통계 · 서술형 · 경시형", "M3-2 수료", 3.17, 1, 12.7, 10, 240000, 180000],
  ]],
  ["고등", [
    ["H1-1", "기본", "공통수학1 (고1 · 구 수학 상)", "고1", "다항식 · 방정식과 부등식 · 경우의 수 · 행렬", "배치고사", 3, 2, 24, 10, 560000, null],
    ["H1-2", "기본", "공통수학2 (고1 · 구 수학 하)", "고1", "도형의 방정식 · 집합과 명제 · 함수와 그래프", "H1-1 수료 또는 배치고사", 3, 2, 24, 10, 560000, null],
    ["H2-1", "기본", "대수 (일반선택 · 구 수학Ⅰ)", "고2", "지수함수와 로그함수 · 삼각함수 · 수열", "H1-2 수료 또는 배치고사", 3, 2, 24, 10, 560000, null],
    ["H2-2", "기본", "미적분Ⅰ (일반선택 · 구 수학Ⅱ)", "고2", "함수의 극한과 연속 · 미분 · 적분", "H2-1 수료 또는 배치고사", 3, 2, 24, 10, 560000, null],
    ["H2-3", "기본", "확률과 통계 (일반선택)", "고2", "경우의 수 · 확률 · 통계", "H2-2 수료 또는 배치고사", 3, 2, 24, 10, 560000, null],
    ["H3-1", "기본", "미적분Ⅱ (진로선택 · 구 미적분)", "고3", "수열의 극한 · 미분법 · 적분법", "H2-3 수료 또는 배치고사", 3, 2, 24, 10, 560000, null],
    ["H3-2", "기본", "기하 (진로선택)", "고3", "이차곡선 · 공간도형과 공간좌표 · 벡터", "H3-1 수료 또는 배치고사", 3, 2, 24, 10, 560000, null],
    ["HS1-1", "심화", "공통수학1 (고1 · 구 수학 상) 심화", "고1", "H1-1 범위 고난도 — 다항식 · 방정식과 부등식 · 경우의 수 · 행렬 · 서술형 · 경시형", "H1-1 수료", 3.17, 1, 12.7, 10, 280000, 210000],
    ["HS1-2", "심화", "공통수학2 (고1 · 구 수학 하) 심화", "고1", "H1-2 범위 고난도 — 도형의 방정식 · 집합과 명제 · 함수와 그래프 · 서술형 · 경시형", "H1-2 수료", 3.17, 1, 12.7, 10, 280000, 210000],
    ["HS2-1", "심화", "대수 (일반선택 · 구 수학Ⅰ) 심화", "고2", "H2-1 범위 고난도 — 지수함수와 로그함수 · 삼각함수 · 수열 · 서술형 · 경시형", "H2-1 수료", 3.17, 1, 12.7, 10, 280000, 210000],
    ["HS2-2", "심화", "미적분Ⅰ (일반선택 · 구 수학Ⅱ) 심화", "고2", "H2-2 범위 고난도 — 함수의 극한과 연속 · 미분 · 적분 · 서술형 · 경시형", "H2-2 수료", 3.17, 1, 12.7, 10, 280000, 210000],
    ["HS2-3", "심화", "확률과 통계 (일반선택) 심화", "고2", "H2-3 범위 고난도 — 경우의 수 · 확률 · 통계 · 서술형 · 경시형", "H2-3 수료", 3.17, 1, 12.7, 10, 280000, 210000],
    ["HS3-1", "심화", "미적분Ⅱ (진로선택 · 구 미적분) 심화", "고3", "H3-1 범위 고난도 — 수열의 극한 · 미분법 · 적분법 · 서술형 · 경시형", "H3-1 수료", 3.17, 1, 12.7, 10, 280000, 210000],
    ["HS3-2", "심화", "기하 (진로선택) 심화", "고3", "H3-2 범위 고난도 — 이차곡선 · 공간도형과 공간좌표 · 벡터 · 서술형 · 경시형", "H3-2 수료", 3.17, 1, 12.7, 10, 280000, 210000],
  ]],
  ["경시 전문대비", [
    ["Olympiad-1", "경시", "중등 경시", "중등", "KMO · KJMO 중등부 대비 — 정수론 · 조합론 · 기하 · 대수 (교과 밖 트랙 포함)", "M3-2 수료", 3.17, 1, 12.7, 10, 350000, 280000],
    ["Olympiad-2", "경시", "공통수학1 경시", "고1", "다항식 · 방정식과 부등식 · 경우의 수 · 행렬 고난도 + 대수 · 조합", "H1-1 수료", 3.17, 1, 12.7, 10, 400000, 320000],
    ["Olympiad-3", "경시", "공통수학2 경시", "고1", "도형의 방정식 · 집합과 명제 · 함수 고난도 + 기하 · 부등식", "H1-2 수료", 3.17, 1, 12.7, 10, 400000, 320000],
  ]],
  ["수능 실전", [
    ["CSAT-1", "수능", "수능 개념 완성", "고3 · 재수", "대수 + 미적분Ⅰ + 확률과 통계 전범위 개념 재정리 · 취약 단원 보강", "고3 · 재수", 3, 2, 24, 10, 640000, null],
    ["CSAT-2", "수능", "수능 기출·유형", "고3 · 재수", "평가원 · 수능 기출 분석 + 유형별 N제 · 4점 문항 훈련", "CSAT-1 수료 또는 배치고사", 3, 2, 24, 10, 640000, null],
    ["CSAT-3", "수능", "수능 파이널", "고3 · 재수", "실전 모의고사 + 시간 운영 전략 + 오답 관리 (9월 이후 개설)", "CSAT-2 수료", 3, 2, 24, 10, 640000, null],
  ]],
  ["수리논술", [
    ["Essay-1", "논술", "수리논술 입문", "고2 이상", "풀이 과정 서술 · 논리 전개 · 답안 형식 · 감점 요인 교정", "H2-2 수료 · 고2 이상", 3, 1, 12, 8, 400000, 320000],
    ["Essay-2", "논술", "수리논술 대학별", "고2 이상", "대학별 출제 유형 분석 (연세 · 한양 · 중앙 · 경희 · 서강 등) · 기출 실전", "Essay-1 수료", 3, 1, 12, 8, 400000, 320000],
    ["Essay-3", "논술", "수리논술 파이널", "고3", "지원 대학 맞춤 실전 답안 작성 + 개별 첨삭 (수능 후 6주 집중)", "Essay-2 수료", 3, 1, 12, 8, 400000, 320000],
  ]],
  ["구술면접", [
    ["Interview-1", "면접", "구술면접 기본", "고2 이상", "개념 구술 설명 · 판서 훈련 · 즉답 대응 · 논리 전개", "H2-2 수료 · 고2 이상", 2, 1, 8, 5, 480000, 400000],
    ["Interview-2", "면접", "구술면접 실전", "고3", "대학별 실전 (서울대 구술 · 의대 MMI · 과기원) · 모의면접 녹화 피드백", "Interview-1 수료", 2, 1, 8, 5, 480000, 400000],
  ]],
];

// 예전 데모 강좌 → 강좌표의 어느 코드로 흡수할지 (회차·수강 기록은 그대로 둡니다)
const LEGACY = { "go2-exp-log": "H2-1", "go1-quadratic": "M3-1" };

const rows = [];
let order = 0;
for (const [category, items] of CATALOG) {
  for (const [code, track, title, grade, curriculum, prerequisite, hours, perWeek, total, capacity, tuition, discount] of items) {
    const weeks = Math.ceil(total / (hours * perWeek));
    rows.push({
      slug: code.toLowerCase(),
      code, track, title, category, grade,
      subject: "수학",
      summary: `${track} · ${scheduleLabel(perWeek, hours, total)} · 정원 ${capacity}명`,
      description: null,
      curriculum, prerequisite,
      hours_per_session: hours, sessions_per_week: perWeek, total_hours: total,
      capacity, tuition, tuition_discount: discount,
      period_days: weeks * 7 + 14, // 수업 기간 + 복습 여유 2주
      is_published: true, is_archived: false,
      sort_order: order++,
    });
  }
}
function scheduleLabel(perWeek, hours, total) {
  const t = (n) => (Number.isInteger(n) ? n : Math.round(n * 10) / 10);
  return `주 ${perWeek}회 ${t(hours)}시간 · 총 ${t(total)}시간`;
}

// ── 저장 ─────────────────────────────────────────────────────────
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

if (URL && KEY) {
  const { createClient } = await import("@supabase/supabase-js");
  const db = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  // schema.sql 이 아직 안 돌아갔으면 있는 칼럼만 넣고, 나머지는 나중에 다시 돌리면 채워집니다 (slug 기준 upsert).
  const OPTIONAL = ["code", "track", "category", "curriculum", "prerequisite", "hours_per_session", "sessions_per_week",
    "total_hours", "tuition", "tuition_discount", "is_archived", "sort_order", "days", "time_text", "start_date", "room"];
  const missing = [];
  for (const col of OPTIONAL) {
    const { error } = await db.from("courses").select(col).limit(1);
    if (error) missing.push(col);
  }
  if (missing.length) {
    console.log(`⚠ 아직 없는 칼럼 ${missing.length}개는 비워 둡니다: ${missing.join(", ")}`);
    console.log("   supabase/schema.sql 을 실행한 뒤 이 스크립트를 다시 돌리면 채워집니다.");
    for (const r of rows) for (const k of missing) delete r[k];
  }
  const { data: existing } = await db.from("courses").select("id, slug");
  const bySlug = new Map((existing ?? []).map((c) => [c.slug, c.id]));
  let added = 0, updated = 0;
  for (const r of rows) {
    let id = bySlug.get(r.slug);
    // 예전 데모 강좌를 이 코드로 흡수
    for (const [legacy, code] of Object.entries(LEGACY)) {
      if (!id && r.slug === code.toLowerCase() && bySlug.has(legacy)) id = bySlug.get(legacy);
    }
    const { error } = id
      ? await db.from("courses").update(r).eq("id", id)
      : await db.from("courses").insert(r);
    if (error) { console.log(`❌ ${r.code}: ${error.message}`); continue; }
    id ? updated++ : added++;
  }
  console.log(`✅ Supabase: ${added}개 추가, ${updated}개 갱신 (총 ${rows.length}개)`);
} else {
  const FILE = ".data/db.json";
  const d = JSON.parse(readFileSync(FILE, "utf8"));
  const bySlug = new Map(d.courses.map((c) => [c.slug, c]));
  let added = 0, updated = 0;
  for (const r of rows) {
    let c = bySlug.get(r.slug);
    for (const [legacy, code] of Object.entries(LEGACY)) {
      if (!c && r.code === code && bySlug.has(legacy)) c = bySlug.get(legacy);
    }
    if (c) { Object.assign(c, r); updated++; }
    else { d.courses.push({ id: randomUUID(), teacher_id: null, created_at: new Date().toISOString(), ...r }); added++; }
  }
  writeFileSync(FILE + ".tmp", JSON.stringify(d, null, 2));
  renameSync(FILE + ".tmp", FILE);
  console.log(`✅ 로컬(.data/db.json): ${added}개 추가, ${updated}개 갱신 (총 ${rows.length}개)`);
}
