// Supabase 에 테스트용 선생님 계정을 넣습니다 (schema.sql 을 먼저 실행해야 합니다).
//   node scripts/seed-teachers.mjs
// 이미 같은 아이디가 있으면 건너뜁니다. 강좌 담당도 같이 정합니다: 고2 지수로그 → 구경호, 고1 이차함수 → 김민수.
import { readFileSync, existsSync } from "node:fs";
import { randomBytes, scryptSync } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

for (const line of existsSync(".env.local") ? readFileSync(".env.local", "utf8").split(/\r?\n/) : []) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!URL || !KEY) { console.log("❌ .env.local 에 Supabase 키가 없습니다."); process.exit(1); }
const db = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

// lib/teacher.ts 와 같은 형식
const hashPassword = (pw) => { const salt = randomBytes(16).toString("hex"); return `scrypt$${salt}$${scryptSync(pw, salt, 64).toString("hex")}`; };

const wanted = [
  { name: "구경호", login_id: "owner", password: "1234", role: "owner", courseSlug: "go2-exp-log" },
  { name: "김민수", login_id: "minsu", password: "1234", role: "teacher", courseSlug: "go1-quadratic" },
];

const probe = await db.from("teachers").select("id").limit(1);
if (probe.error) {
  console.log(`❌ teachers 테이블이 없습니다: ${probe.error.message}`);
  console.log("   Supabase SQL Editor 에서 supabase/schema.sql 을 먼저 실행하세요.");
  process.exit(1);
}

for (const t of wanted) {
  const { data: existing } = await db.from("teachers").select("id").eq("login_id", t.login_id).maybeSingle();
  let id = existing?.id;
  if (id) {
    console.log(`· ${t.name} (${t.login_id}) 이미 있음`);
  } else {
    const { data, error } = await db
      .from("teachers")
      .insert({ name: t.name, login_id: t.login_id, password_hash: hashPassword(t.password), role: t.role, active: true })
      .select("id")
      .single();
    if (error) { console.log(`❌ ${t.name}: ${error.message}`); continue; }
    id = data.id;
    console.log(`✓ ${t.name} (${t.login_id} / ${t.password}) ${t.role === "owner" ? "원장" : "선생님"}`);
  }
  const { data: course } = await db.from("courses").select("id, title, teacher_id").eq("slug", t.courseSlug).maybeSingle();
  if (course && !course.teacher_id) {
    const { error } = await db.from("courses").update({ teacher_id: id }).eq("id", course.id);
    console.log(error ? `  ❌ 담당 지정 실패: ${error.message}` : `  → ${course.title} 담당`);
  }
}
console.log("\n로그인: http://localhost:3000/admin/login  (아이디 없이 ADMIN_PASSWORD 를 넣으면 마스터 원장)");
