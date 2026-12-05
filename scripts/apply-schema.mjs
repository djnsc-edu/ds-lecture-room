// DB 에 직접 붙어 supabase/schema.sql 을 적용하고, 앱이 쓰는 service_role 롤에 권한을 부여합니다.
// 브라우저 SQL Editor 없이 스키마를 올리고 싶을 때 이걸 씁니다.
//   node scripts/apply-schema.mjs
// .env.local 의 DATABASE_URL (session pooler, 5432) 을 씁니다. 여러 번 실행해도 안전합니다.
import { readFileSync, existsSync } from "node:fs";
import pg from "pg";

for (const line of existsSync(".env.local") ? readFileSync(".env.local", "utf8").split(/\r?\n/) : []) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) {
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const URL = process.env.DATABASE_URL || "";
if (!URL) {
  console.log("❌ .env.local 에 DATABASE_URL 이 없습니다. Supabase > Connect > Session pooler 문자열을 넣으세요.");
  process.exit(1);
}

const schema = readFileSync("supabase/schema.sql", "utf8");

// 앱은 service_role 키로 접속하는데, 스키마가 RLS 만 켜고 권한은 안 줘서 permission denied 가 납니다.
const grants = `
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all routines in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on routines to service_role;
`;

const client = new pg.Client({ connectionString: URL });
try {
  await client.connect();
  console.log("✓ DB 접속 성공");
  await client.query(schema);
  console.log("✓ schema.sql 적용 (테이블·칼럼)");
  await client.query(grants);
  console.log("✓ service_role 권한 부여");
  const { rows } = await client.query(
    "select count(*)::int as n from information_schema.tables where table_schema='public'"
  );
  console.log(`✓ public 스키마 테이블 ${rows[0].n}개`);
  console.log("\n✅ 끝났습니다. node scripts/check-supabase.mjs 로 앱 키 접속을 확인하세요.");
} catch (e) {
  console.log(`❌ 실패: ${e.message}`);
  process.exit(1);
} finally {
  await client.end();
}
