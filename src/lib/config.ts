export const ACADEMY = process.env.NEXT_PUBLIC_ACADEMY_NAME || "도성학원";
export const SITE_TITLE = `${ACADEMY} 강의실`;

/** 로그인 유지 기간 (일) */
export const SESSION_DAYS = 30;

/** 이 비율 이상 보면 "시청 완료"로 봅니다. */
export const COMPLETE_THRESHOLD = 0.9;

/**
 * 성적·과제·출석·수업일정 등 "학원 학사 기능"을 학생·관리자 화면에 보일지.
 * 이 사이트는 온라인 강의에 집중하므로 기본 꺼짐. 코드·데이터는 지우지 않고 이 플래그로만 끈다.
 */
export const showAcademicFeatures = false;

/** 공개 메인 화면 문구·대표 이미지. 운영자가 자유롭게 바꾸는 자리. */
export const MAIN_HERO = {
  /** 큰 문구 */
  heading: "도성학원 온라인 강의",
  /** 작은 설명 문구 */
  sub: "서초·반포 소수정예 수업을 온라인으로.",
  /** 대표 썸네일 경로(public/ 기준). 비우면 회색 칸으로 표시 */
  image: "",
};

export function percentOf(watchedSec: number, durationSec: number) {
  if (!durationSec) return 0;
  return Math.min(100, Math.round((watchedSec / durationSec) * 100));
}

export function fmtClock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** 다른 학생에게 이름을 다 드러내지 않습니다. "김서현" → "김*현", "이수" → "이*" */
export function maskName(name: string) {
  const n = (name ?? "").trim();
  if (n.length <= 1) return n;
  if (n.length === 2) return `${n[0]}*`;
  return `${n[0]}${"*".repeat(n.length - 2)}${n[n.length - 1]}`;
}

export function fmtDate(d: string) {
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  if (!y || !m || !day) return d;
  const wd = "일월화수목금토"[new Date(y, m - 1, day).getDay()];
  return `${m}월 ${day}일 (${wd})`;
}

/** 질문·공지처럼 시각까지 보여야 할 때 */
export function fmtDateTime(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 자료를 여는 주소. 올린 파일은 자격 확인을 거치는 api 경로로, 외부 링크는 그대로 */
export function materialHref(m: { id: string; url: string; storage_path: string | null }) {
  return m.storage_path ? `/api/files/${m.id}` : m.url;
}

/** 자료 버튼 문구 — 올린 파일은 내려받기, 외부 링크는 새 탭으로 연다 */
export function materialAction(m: { storage_path: string | null }) {
  return m.storage_path ? "내려받기" : "열기 ↗";
}

/**
 * 자료 링크에 붙일 속성.
 * 올린 파일은 `/api/files/[id]` 가 attachment 로 내려보내므로 같은 탭에서 바로 받아지고(빈 탭을 남기지 않게 target 없음),
 * 외부 링크는 새 탭으로 연다.
 */
export function materialLinkProps(m: { storage_path: string | null }) {
  return m.storage_path
    ? { download: true }
    : { target: "_blank" as const, rel: "noreferrer" };
}

/** 자료 옆에 붙는 짧은 종류 표시 */
export function materialLabel(m: { kind: string; storage_path: string | null; size_bytes?: number | null }) {
  if (m.kind === "link") return "링크";
  const ext = m.storage_path ? (/\.([a-z0-9]+)$/i.exec(m.storage_path)?.[1] ?? "").toUpperCase() : "PDF";
  const size = m.size_bytes ? ` · ${fmtBytes(m.size_bytes)}` : "";
  return `${ext || "파일"}${size}`;
}

export function fmtBytes(n: number) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))}KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)}MB`;
}

/** 480000 → "480,000원" */
export function won(n: number) {
  return `${Math.round(n || 0).toLocaleString("ko-KR")}원`;
}

/** 강좌의 실제 판매가 — 할인가가 있으면 그쪽을 씁니다. 결제 금액의 기준. */
export function priceOf(c: { price: number; sale_price: number | null; is_free: boolean }) {
  if (c.is_free) return 0;
  return c.sale_price != null && c.sale_price < c.price ? c.sale_price : c.price;
}

/** 강좌 포인트 색. 없으면 브랜드색(--accent). 공개 메인 카드·공개 상세에서 씀. */
export function courseAccent(c: { accent_color: string | null }) {
  return c.accent_color && /^#[0-9a-fA-F]{6}$/.test(c.accent_color) ? c.accent_color : "var(--accent)";
}

/** 강좌 가격 한 줄 표기. 무료/정가/할인가. */
export function priceLabel(c: { price: number; sale_price: number | null; is_free: boolean }) {
  const p = priceOf(c);
  return p === 0 ? "무료" : won(p);
}

export function daysLeft(expiresAt: string | null) {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - Date.now();
  return Math.ceil(ms / 86400000);
}

export const ORDER_LABEL: Record<string, string> = {
  pending: "결제 대기",
  paid: "결제 완료",
  canceled: "결제 취소",
  failed: "결제 실패",
  refunded: "환불 완료",
};
