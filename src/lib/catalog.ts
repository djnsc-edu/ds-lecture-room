/**
 * 강좌표(카탈로그) 표시 규칙 — 학생 강좌 탭과 강좌 상세가 같이 씁니다.
 * 데이터 자체는 courses 표에 있고(scripts/seed-catalog.mjs 로 넣음), 여기는 순서·안내문·표기 함수만.
 */

/** 분류 표시 순서. courses.category 가 여기 없으면 뒤에 붙습니다. */
export const CATEGORY_ORDER = ["중등", "고등", "경시 전문대비", "수능 실전", "수리논술", "구술면접"];

/** 분류 머리에 붙는 안내 */
export const CATEGORY_NOTES: Record<string, string> = {
  "수능 실전": "2028 수능부터 선택과목 폐지 — 대수 + 미적분Ⅰ + 확률과 통계 공통 출제",
  "수리논술": "첨삭 부담으로 정원 8명",
  "구술면접": "개별 구술 훈련으로 정원 5명",
};

/** 분류 옆 영문 약칭 (M · MS 처럼) */
export const CATEGORY_TAGS: Record<string, string> = {
  "중등": "M · MS",
  "고등": "H · HS",
  "경시 전문대비": "Olympiad",
  "수능 실전": "CSAT",
  "수리논술": "Essay",
  "구술면접": "Interview",
};

export const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"];

export type ScheduleFields = {
  days: string | null;
  time_text: string | null;
  start_date: string | null;
  room: string | null;
};

/** 요일 문자열 "월,수" → ["월","수"] (표시 순서대로) */
export function daysOf(c: ScheduleFields) {
  const set = new Set((c.days ?? "").split(",").map((d) => d.trim()).filter(Boolean));
  return WEEKDAYS.filter((d) => set.has(d));
}

/** "월·수 19:00~22:00" — 시간표가 없으면 null */
export function scheduleLine(c: ScheduleFields) {
  const d = daysOf(c);
  if (!d.length && !c.time_text) return null;
  return [d.length ? d.join("·") : null, c.time_text].filter(Boolean).join(" ");
}

export function hasTimetable(c: ScheduleFields) {
  return daysOf(c).length > 0;
}

export type CatalogFields = {
  hours_per_session: number | null;
  sessions_per_week: number | null;
  total_hours: number | null;
  capacity: number | null;
};

/** "주 2회 · 3시간 · 총 24시간" */
export function scheduleText(c: CatalogFields) {
  const parts: string[] = [];
  if (c.sessions_per_week) parts.push(`주 ${c.sessions_per_week}회`);
  if (c.hours_per_session) parts.push(`${trim(c.hours_per_session)}시간`);
  if (c.total_hours) parts.push(`총 ${trim(c.total_hours)}시간`);
  return parts.join(" · ");
}

function trim(n: number) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

export function sortByCategory<T extends { category: string | null; sort_order: number }>(list: T[]) {
  return list.slice().sort((a, b) => {
    const ia = CATEGORY_ORDER.indexOf(a.category ?? ""), ib = CATEGORY_ORDER.indexOf(b.category ?? "");
    if (ia !== ib) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.sort_order - b.sort_order;
  });
}

/** 분류별로 묶어 [분류, 강좌들] 배열로. 순서는 CATEGORY_ORDER → sort_order */
export function groupByCategory<T extends { category: string | null; sort_order: number }>(list: T[]) {
  const out = new Map<string, T[]>();
  for (const c of sortByCategory(list)) {
    const key = c.category ?? "기타";
    if (!out.has(key)) out.set(key, []);
    out.get(key)!.push(c);
  }
  return [...out.entries()];
}
