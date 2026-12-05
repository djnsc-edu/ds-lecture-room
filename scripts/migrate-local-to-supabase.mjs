// 로컬 파일 DB(.data/db.json)의 데이터를 Supabase 로 옮깁니다.
//   node scripts/migrate-local-to-supabase.mjs
// id 기준 upsert 라서 여러 번 실행해도 같은 행이 두 번 들어가지 않습니다.
// 외래키 순서대로 넣습니다 (학생·강좌 → 회차 → 주문 → 수강·배정 → 기록).
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

for (const line of existsSync(".env.local") ? readFileSync(".env.local", "utf8").split(/\r?\n/) : []) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!URL || !KEY) {
  console.log("❌ .env.local 에 Supabase 키가 없습니다. 먼저 node scripts/check-supabase.mjs 로 연결을 확인하세요.");
  process.exit(1);
}
const FILE = process.env.LOCAL_DB_FILE || ".data/db.json";
if (!existsSync(FILE)) {
  console.log(`❌ ${FILE} 이 없습니다. npm run seed 로 먼저 만들 수 있습니다.`);
  process.exit(1);
}

const local = JSON.parse(readFileSync(FILE, "utf8"));
const db = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

// 부모 테이블이 먼저 들어가야 외래키가 성립합니다.
const ORDER = [
  "teachers", "students", "courses", "lectures", "materials",
  "enrollments", "assignments", "progress", "quizzes", "quiz_questions",
  "quiz_attempts", "notices", "questions",
  "sessions", "attendance", "tasks", "task_submissions", "exams", "exam_scores",
];

let failed = false;
for (const table of ORDER) {
  const rows = local[table] ?? [];
  if (rows.length === 0) { console.log(`· ${table.padEnd(15)} 0행 (건너뜀)`); continue; }
  const { error } = await db.from(table).upsert(rows, { onConflict: "id" });
  if (error) {
    failed = true;
    console.log(`❌ ${table.padEnd(15)} ${rows.length}행 실패: ${error.message}`);
    if (error.details) console.log(`   ${error.details}`);
  } else {
    console.log(`✓ ${table.padEnd(15)} ${rows.length}행`);
  }
}

if (failed) {
  console.log("\n일부 테이블이 실패했습니다. 위 메시지를 확인하고 다시 실행하세요 (이미 들어간 행은 그대로 두고 이어서 넣습니다).");
  process.exit(1);
}
console.log("\n✅ 옮겼습니다. 학생 로그인 (이름 / 코드):");
for (const s of local.students ?? []) console.log(`   ${s.name}  ${s.access_code}`);
