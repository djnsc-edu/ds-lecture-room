// Supabase 연결 점검: .env.local 의 키로 실제 접속해서 스키마가 다 올라갔는지 확인합니다.
//   node scripts/check-supabase.mjs
// 키가 비어 있으면, 테이블이 빠졌으면, 새 칼럼이 없으면 각각 무엇을 하면 되는지 알려 줍니다.
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const envFile = ".env.local";
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

if (!URL || !KEY) {
  console.log("❌ .env.local 에 NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 비어 있습니다.");
  console.log("   Supabase 대시보드 > Project Settings > API 에서 Project URL 과 service_role 키를 복사해 넣으세요.");
  process.exit(1);
}
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(URL)) {
  console.log(`⚠ URL 형식이 낯섭니다: ${URL}  (보통 https://xxxx.supabase.co 형태)`);
}
if (!KEY.startsWith("eyJ") && !KEY.startsWith("sb_secret_")) {
  console.log("⚠ 키가 service_role 키가 아닐 수 있습니다. anon 키를 넣으면 RLS 때문에 모든 질의가 빈 결과를 돌려줍니다.");
}

const db = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

// schema.sql 에 있는 테이블 전부
const TABLES = [
  "teachers", "students", "courses", "lectures", "materials", "assignments", "enrollments",
  "progress", "quizzes", "quiz_questions", "quiz_attempts", "notices", "questions",
  "sessions", "attendance", "tasks", "task_submissions", "exams", "exam_scores",
];
// 나중에 추가된 칼럼 — schema.sql 을 다시 돌리면 생깁니다
const COLUMNS = [
  ["students", "parent_phone"],
  ["lectures", "course_id"],
  ["lectures", "is_preview"],
  ["assignments", "source"],
  ["questions", "at_sec"],
  ["questions", "is_private"],
  ["questions", "answered_by"],
  ["courses", "teacher_id"],
  ["courses", "code"],
  ["courses", "is_archived"],
  ["courses", "days"],
  ["lectures", "unit"],
  ["students", "parent_token"],
  ["materials", "storage_path"],
  ["materials", "section"],
];

let ok = true;
const missingTables = [];
for (const t of TABLES) {
  // head 요청은 오류 본문이 비어 와서 없는 테이블도 통과해 버립니다. 실제로 한 줄 읽어 봅니다.
  const { error, count } = await db.from(t).select("*", { count: "exact" }).limit(1);
  if (error) {
    ok = false;
    if (error.code === "42P01" || error.code === "PGRST205" || /does not exist|Could not find the table/i.test(error.message)) missingTables.push(t);
    else console.log(`❌ ${t}: ${error.message}`);
  } else {
    console.log(`✓ ${t.padEnd(15)} ${count ?? 0}행`);
  }
}
if (missingTables.length) {
  console.log(`\n❌ 없는 테이블: ${missingTables.join(", ")}`);
  console.log("   Supabase 대시보드 > SQL Editor 에 supabase/schema.sql 을 통째로 붙여넣고 Run 하세요.");
}

const missingCols = [];
for (const [t, c] of COLUMNS) {
  if (missingTables.includes(t)) continue;
  const { error } = await db.from(t).select(c).limit(1);
  if (error) missingCols.push(`${t}.${c}`);
}
if (missingCols.length) {
  ok = false;
  console.log(`\n❌ 없는 칼럼: ${missingCols.join(", ")}`);
  console.log("   schema.sql 을 SQL Editor 에서 한 번 더 실행하면 추가됩니다 (여러 번 실행해도 안전).");
}

// 수업 자료 버킷 — 없으면 만듭니다 (비공개)
{
  const { data: buckets, error } = await db.storage.listBuckets();
  if (error) {
    console.log(`⚠ Storage 확인 실패: ${error.message}`);
  } else if (!buckets.some((b) => b.name === "materials")) {
    const { error: e2 } = await db.storage.createBucket("materials", { public: false, fileSizeLimit: 20 * 1024 * 1024 });
    console.log(e2 ? `❌ materials 버킷 생성 실패: ${e2.message}` : "✓ materials 버킷을 만들었습니다 (비공개)");
    if (e2) ok = false;
  } else {
    const b = buckets.find((b) => b.name === "materials");
    console.log(`✓ materials 버킷 (${b.public ? "⚠ 공개 — 비공개로 바꾸세요" : "비공개"})`);
    if (b.public) ok = false;
  }
}

if (ok) {
  console.log("\n✅ Supabase 연결과 스키마가 정상입니다. dev 서버를 다시 시작하면 이 DB를 씁니다.");
  console.log("   첫 학생은 /admin/students 에서 등록하고 '결제 없이 수강 열기'로 배정하세요.");
} else {
  process.exit(1);
}
