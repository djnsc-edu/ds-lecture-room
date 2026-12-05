export const ACADEMY = process.env.NEXT_PUBLIC_ACADEMY_NAME || "도성학원";
export const SITE_TITLE = `${ACADEMY} 강의실`;

/** 로그인 유지 기간 (일) */
export const SESSION_DAYS = 30;

/** 이 비율 이상 보면 "시청 완료"로 봅니다. */
export const COMPLETE_THRESHOLD = 0.9;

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

/** 결제 내역처럼 시각까지 보여야 할 때 */
export function fmtDateTime(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 12000 → "12,000원" */
export function won(n: number) {
  return `${Math.round(n || 0).toLocaleString("ko-KR")}원`;
}

/** 강좌의 실제 판매가 — 할인가가 있으면 그쪽을 씁니다. */
export function priceOf(c: { price: number; sale_price: number | null; is_free: boolean }) {
  if (c.is_free) return 0;
  return c.sale_price != null && c.sale_price < c.price ? c.sale_price : c.price;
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
