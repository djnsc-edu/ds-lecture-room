import { randomUUID } from "crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "fs";
import { dirname, join } from "path";

/**
 * Supabase 없이 혼자 돌려볼 때 쓰는 로컬 저장소입니다.
 *
 * `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` 가 비어 있으면
 * `lib/supabase.ts` 가 이 구현을 대신 내보냅니다. 파일 한 개(.data/db.json)에
 * 전부 담기므로 노트북에서 바로 띄워보고, 지우고 싶으면 그 파일만 지우면 됩니다.
 *
 * supabase-js 의 쿼리 빌더 중 **이 프로젝트가 실제로 쓰는 부분만** 흉내 냅니다.
 * 그래서 나중에 Supabase 키를 채워 넣으면 애플리케이션 코드는 한 줄도 안 바뀝니다.
 * 운영(여러 인스턴스·동시 요청)에는 쓰지 마세요 — 파일 통째로 쓰기라 경합에 약합니다.
 */

const FILE = process.env.LOCAL_DB_FILE || join(process.cwd(), ".data", "db.json");

type Row = Record<string, any>;
type Store = Record<string, Row[]>;

const TABLES = [
  "teachers",
  "students",
  "courses",
  "lectures",
  "materials",
  "assignments",
  "enrollments",
  "progress",
  "quizzes",
  "quiz_questions",
  "quiz_attempts",
  "notices",
  "questions",
  "sessions",
  "attendance",
  "tasks",
  "task_submissions",
  "exams",
  "exam_scores",
  "posts",
  "post_comments",
];

/** 컬럼을 안 채우고 insert 했을 때 DB가 대신 넣어주던 기본값들 */
const DEFAULTS: Record<string, Row> = {
  teachers: { role: "teacher", active: true },
  students: { active: true, note: null, phone: null, parent_phone: null, parent_token: null },
  courses: {
    subject: null, grade: null, summary: null, description: null,
    period_days: 90, capacity: null, is_published: false, is_archived: false, teacher_id: null,
    code: null, track: null, category: null, curriculum: null, prerequisite: null,
    hours_per_session: null, sessions_per_week: null, total_hours: null, tuition: null, tuition_discount: null, sort_order: 0,
    days: null, time_text: null, start_date: null, room: null,
  },
  lectures: { source: "vimeo", duration_sec: 3000, course_id: null, is_preview: false, summary: null, unit: null },
  materials: { kind: "pdf", lecture_id: null, course_id: null, url: "", storage_path: null, size_bytes: null, section: null },
  assignments: { due_date: null, source: "manual" },
  enrollments: { source: "manual", status: "active", expires_at: null },
  progress: { watched_sec: 0, last_position_sec: 0 },
  quizzes: { title: "확인 문제", pass_score: 60 },
  quiz_questions: { seq: 1, choices: [], answer: 0, explanation: null },
  quiz_attempts: { answers: [], score: 0, passed: false },
  notices: { pinned: false, course_id: null },
  questions: { answer: null, answered_at: null, answered_by: null, lecture_id: null },
  sessions: { session_no: 1, start_time: null, end_time: null, room: null, zoom_url: null, topic: null },
  attendance: { status: "present", note: null },
  tasks: { lecture_id: null, body: null, due_at: null, max_score: 100, allow_file: true, created_by: null },
  task_submissions: { body: null, storage_path: null, file_name: null, size_bytes: null, score: null, feedback: null, graded_at: null, graded_by: null },
  exams: { exam_date: null, max_score: 100 },
  exam_scores: { note: null },
  posts: { pinned: false },
  post_comments: {},
};

/** created_at 처럼 now() 기본값이 걸려 있던 컬럼 */
const TIMESTAMPS: Record<string, string[]> = {
  teachers: ["created_at"],
  students: ["created_at"],
  courses: ["created_at"],
  lectures: ["created_at"],
  materials: ["created_at"],
  assignments: ["created_at"],
  enrollments: ["created_at", "started_at"],
  progress: ["first_viewed_at", "updated_at"],
  quizzes: ["created_at"],
  quiz_questions: ["created_at"],
  quiz_attempts: ["submitted_at"],
  notices: ["created_at"],
  questions: ["created_at"],
  sessions: ["created_at"],
  attendance: ["marked_at"],
  tasks: ["created_at"],
  task_submissions: ["submitted_at"],
  exams: ["created_at"],
  exam_scores: ["updated_at"],
  posts: ["created_at"],
  post_comments: ["created_at"],
};

// ── 파일 입출력 ────────────────────────────────────────────────────

/**
 * 개발 서버는 라우트를 **여러 워커 프로세스**에 나눠 실행합니다.
 * 프로세스마다 이 모듈이 따로 올라가므로, 메모리에 한 번 읽은 내용을 계속 들고 있으면
 * 한쪽 워커가 다른 워커의 저장 결과를 통째로 덮어씁니다
 * (진도 저장은 API 라우트에서, 나머지는 서버 액션에서 처리되기 때문에 실제로 부딪힙니다).
 *
 * 그래서 파일이 바뀌었는지(mtime·크기)를 매번 확인하고, 바뀌었으면 다시 읽습니다.
 * 파일이 작아서 비용은 무시할 만합니다.
 */
let cache: Store | null = null;
let stamp = "";

function currentStamp(): string {
  try {
    const st = statSync(/* turbopackIgnore: true */ FILE);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return "";
  }
}

function load(): Store {
  const now = currentStamp();
  if (cache && now === stamp) return cache;

  let raw: Store = {};
  try {
    if (existsSync(/* turbopackIgnore: true */ FILE)) {
      raw = JSON.parse(readFileSync(/* turbopackIgnore: true */ FILE, "utf8")) as Store;
    }
  } catch {
    raw = {};
  }
  for (const t of TABLES) if (!Array.isArray(raw[t])) raw[t] = [];
  cache = raw;
  stamp = now;
  return cache;
}

function save() {
  if (!cache) return;
  try {
    mkdirSync(/* turbopackIgnore: true */ dirname(FILE), { recursive: true });
    // 임시 파일에 쓰고 바꿔치기 — 읽는 쪽이 반쪽짜리 JSON을 보지 않게 합니다.
    const tmp = `${FILE}.${process.pid}.tmp`;
    writeFileSync(/* turbopackIgnore: true */ tmp, JSON.stringify(cache, null, 2), "utf8");
    renameSync(/* turbopackIgnore: true */ tmp, FILE);
    stamp = currentStamp();
  } catch (e) {
    console.error("[localdb] 저장 실패:", e);
  }
}

// ── 필터 ──────────────────────────────────────────────────────────

type Filter = { col: string; op: string; val: any };

function matches(row: Row, f: Filter): boolean {
  const v = row[f.col];
  switch (f.op) {
    case "eq":
      return String(v) === String(f.val);
    case "neq":
      return String(v) !== String(f.val);
    case "in":
      return (f.val as any[]).some((x) => String(x) === String(v));
    case "gt":
      return v != null && v > f.val;
    case "gte":
      return v != null && v >= f.val;
    case "lt":
      return v != null && v < f.val;
    case "lte":
      return v != null && v <= f.val;
    case "is":
      if (f.val === null) return v === null || v === undefined;
      return v === f.val;
    case "not_is":
      if (f.val === null) return v !== null && v !== undefined;
      return v !== f.val;
    case "like":
    case "ilike": {
      const pat = String(f.val).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*");
      return new RegExp(`^${pat}$`, f.op === "ilike" ? "i" : "").test(String(v ?? ""));
    }
    default:
      return true;
  }
}

/** PostgREST 의 select 문자열에서 컬럼 이름만 뽑아냅니다. (임베드는 쓰지 않습니다) */
function pickColumns(sel: string): string[] | null {
  const s = sel.trim();
  if (!s || s === "*") return null;
  if (s.includes("(")) return null; // 혹시 임베드가 오면 전체를 돌려줍니다
  return s.split(",").map((c) => c.trim()).filter(Boolean);
}

function project(rows: Row[], sel: string): Row[] {
  const cols = pickColumns(sel);
  if (!cols) return rows.map((r) => ({ ...r }));
  return rows.map((r) => {
    const o: Row = {};
    for (const c of cols) o[c] = r[c] ?? null;
    return o;
  });
}

// ── 쿼리 빌더 ──────────────────────────────────────────────────────

type Result<T = any> = { data: T; error: null | { message: string }; count?: number | null };

class Query implements PromiseLike<Result> {
  private filters: Filter[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private limitN: number | null = null;
  private offsetN = 0;
  private selection = "*";
  private wantCount = false;
  private headOnly = false;
  private mode: "none" | "maybeSingle" | "single" = "none";
  private returning = false;

  constructor(
    private table: string,
    private op: "select" | "insert" | "update" | "delete" | "upsert",
    private payload?: any,
    private opts?: { onConflict?: string }
  ) {}

  // 필터 -----------------------------------------------------------
  eq(col: string, val: any) { this.filters.push({ col, op: "eq", val }); return this; }
  neq(col: string, val: any) { this.filters.push({ col, op: "neq", val }); return this; }
  in(col: string, val: any[]) { this.filters.push({ col, op: "in", val }); return this; }
  gt(col: string, val: any) { this.filters.push({ col, op: "gt", val }); return this; }
  gte(col: string, val: any) { this.filters.push({ col, op: "gte", val }); return this; }
  lt(col: string, val: any) { this.filters.push({ col, op: "lt", val }); return this; }
  lte(col: string, val: any) { this.filters.push({ col, op: "lte", val }); return this; }
  is(col: string, val: any) { this.filters.push({ col, op: "is", val }); return this; }
  not(col: string, op: string, val: any) { this.filters.push({ col, op: `not_${op}`, val }); return this; }

  // 정렬·개수 -------------------------------------------------------
  order(col: string, o?: { ascending?: boolean }) {
    this.orders.push({ col, asc: o?.ascending !== false });
    return this;
  }
  limit(n: number) { this.limitN = n; return this; }
  /** PostgREST 의 range(from, to) — 둘 다 포함. pageAll 이 씁니다 */
  range(from: number, to: number) { this.offsetN = from; this.limitN = to - from + 1; return this; }
  maybeSingle() { this.mode = "maybeSingle"; return this; }
  single() { this.mode = "single"; return this; }

  select(sel = "*", o?: { count?: "exact"; head?: boolean }) {
    this.selection = sel;
    if (o?.count) this.wantCount = true;
    if (o?.head) this.headOnly = true;
    if (this.op !== "select") this.returning = true;
    return this;
  }

  // 실행 -----------------------------------------------------------
  private rows(): Row[] {
    return load()[this.table] ?? [];
  }

  private filtered(list: Row[]): Row[] {
    return list.filter((r) => this.filters.every((f) => matches(r, f)));
  }

  private sorted(list: Row[]): Row[] {
    if (!this.orders.length) return list;
    return [...list].sort((a, b) => {
      for (const { col, asc } of this.orders) {
        const x = a[col];
        const y = b[col];
        if (x === y) continue;
        if (x === null || x === undefined) return asc ? -1 : 1;
        if (y === null || y === undefined) return asc ? 1 : -1;
        const c = x < y ? -1 : 1;
        return asc ? c : -c;
      }
      return 0;
    });
  }

  private prepare(row: Row): Row {
    const out: Row = { ...DEFAULTS[this.table], ...row };
    if (!out.id) out.id = randomUUID();
    const now = new Date().toISOString();
    for (const c of TIMESTAMPS[this.table] ?? []) if (out[c] == null) out[c] = now;
    return out;
  }

  private conflictKeys(): string[] {
    const oc = this.opts?.onConflict;
    if (oc) return oc.split(",").map((s) => s.trim());
    return ["id"];
  }

  private run(): Result {
    const store = load();
    const table = (store[this.table] ??= []);

    if (this.op === "select") {
      const hits = this.sorted(this.filtered(table));
      const count = hits.length;
      if (this.headOnly) return { data: null, error: null, count };
      const sliced = this.limitN == null ? hits.slice(this.offsetN) : hits.slice(this.offsetN, this.offsetN + this.limitN);
      const data = project(sliced, this.selection);
      if (this.mode !== "none") {
        if (data.length === 0) {
          return this.mode === "single"
            ? { data: null, error: { message: "no rows" } }
            : { data: null, error: null };
        }
        return { data: data[0], error: null, count: this.wantCount ? count : undefined };
      }
      return { data, error: null, count: this.wantCount ? count : undefined };
    }

    if (this.op === "insert") {
      const incoming: Row[] = Array.isArray(this.payload) ? this.payload : [this.payload];
      const made = incoming.map((r) => this.prepare(r));
      table.push(...made);
      save();
      return this.finishWrite(made);
    }

    if (this.op === "upsert") {
      const incoming: Row[] = Array.isArray(this.payload) ? this.payload : [this.payload];
      const keys = this.conflictKeys();
      const made: Row[] = [];
      for (const r of incoming) {
        const i = table.findIndex((existing) =>
          keys.every((k) => String(existing[k]) === String(r[k]))
        );
        if (i >= 0) {
          table[i] = { ...table[i], ...r };
          made.push(table[i]);
        } else {
          const fresh = this.prepare(r);
          table.push(fresh);
          made.push(fresh);
        }
      }
      save();
      return this.finishWrite(made);
    }

    if (this.op === "update") {
      const hits = this.filtered(table);
      for (const r of hits) Object.assign(r, this.payload);
      save();
      return this.finishWrite(hits);
    }

    // delete
    const doomed = new Set(this.filtered(table));
    store[this.table] = table.filter((r) => !doomed.has(r));
    save();
    return this.finishWrite([...doomed]);
  }

  private finishWrite(rows: Row[]): Result {
    if (!this.returning) return { data: null, error: null };
    const data = project(rows, this.selection);
    if (this.mode !== "none") {
      if (data.length === 0) {
        return this.mode === "single"
          ? { data: null, error: { message: "no rows" } }
          : { data: null, error: null };
      }
      return { data: data[0], error: null };
    }
    return { data, error: null };
  }

  then<R1 = Result, R2 = never>(
    onOk?: ((v: Result) => R1 | PromiseLike<R1>) | null,
    onErr?: ((r: any) => R2 | PromiseLike<R2>) | null
  ): PromiseLike<R1 | R2> {
    try {
      return Promise.resolve(this.run()).then(onOk, onErr);
    } catch (e: any) {
      return Promise.resolve({ data: null, error: { message: String(e?.message ?? e) } }).then(
        onOk as any,
        onErr
      );
    }
  }
}

// ── 공개 인터페이스 ─────────────────────────────────────────────────

export const localDb = {
  from(table: string) {
    return {
      select: (sel = "*", o?: { count?: "exact"; head?: boolean }) =>
        new Query(table, "select").select(sel, o),
      insert: (payload: any) => new Query(table, "insert", payload),
      update: (payload: any) => new Query(table, "update", payload),
      upsert: (payload: any, opts?: { onConflict?: string }) =>
        new Query(table, "upsert", payload, opts),
      delete: () => new Query(table, "delete"),
    };
  },
};
