import { createHmac, randomBytes, timingSafeEqual } from "crypto";

/**
 * 포트원(PortOne) V2 결제.
 *
 * 결정의 근거는 CLAUDE.md 에 있습니다 — 판매용으로 넘어갈 때 기성 LMS를 얹는 대신
 * 이 코드에 국내 PG를 붙이는 쪽이 빠르다고 봤고, 그 PG가 포트원입니다.
 *
 * ── 보안의 핵심 ──────────────────────────────────────────────────
 * 브라우저가 "결제됐다"고 알려주는 말은 **믿지 않습니다**.
 * 결제창이 끝나면 서버가 포트원 API로 직접 조회해서
 *   1) 상태가 PAID 인지
 *   2) 금액이 우리가 만든 주문 금액과 정확히 같은지
 * 를 대조한 뒤에야 수강을 열어 줍니다. (`verifyPayment`)
 *
 * ── 키가 없을 때 ─────────────────────────────────────────────────
 * PORTONE_V2_API_SECRET 이 비어 있으면 **테스트 모드**로 돕니다.
 * 결제창을 띄우지 않고 화면에서 바로 승인 처리하며, 화면에도 그렇게 표시됩니다.
 * 실제 돈은 단 한 푼도 오가지 않습니다.
 */

const API = "https://api.portone.io";

export const PORTONE_API_SECRET = process.env.PORTONE_V2_API_SECRET || "";
export const PORTONE_STORE_ID = process.env.NEXT_PUBLIC_PORTONE_STORE_ID || "";
export const PORTONE_CHANNEL_KEY = process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY || "";
export const PORTONE_WEBHOOK_SECRET = process.env.PORTONE_V2_WEBHOOK_SECRET || "";

/** 실제 PG로 결제받을 수 있는 상태인지 */
export const LIVE_PAYMENTS = Boolean(PORTONE_API_SECRET && PORTONE_STORE_ID && PORTONE_CHANNEL_KEY);

/** 가맹점 주문번호. 사람이 읽을 수 있고 겹치지 않게. */
export function newOrderNo() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  return `DS${stamp}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export type VerifyResult =
  | {
      ok: true;
      amount: number;
      method: string | null;
      receiptUrl: string | null;
      paidAt: string | null;
      raw: any;
    }
  | { ok: false; reason: string; raw?: any };

async function portone(path: string, init?: RequestInit) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `PortOne ${PORTONE_API_SECRET}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { message: text };
  }
  return { ok: res.ok, status: res.status, body };
}

/** 결제 한 건을 포트원에서 조회해 상태·금액을 대조합니다. */
export async function verifyPayment(
  paymentId: string,
  expectedAmount: number
): Promise<VerifyResult> {
  if (!PORTONE_API_SECRET) {
    return { ok: false, reason: "포트원 API 시크릿이 설정되지 않았습니다." };
  }

  const { ok, body } = await portone(`/payments/${encodeURIComponent(paymentId)}`);
  if (!ok) {
    return { ok: false, reason: body?.message || "결제 조회에 실패했습니다.", raw: body };
  }

  const status = String(body?.status ?? "");
  if (status !== "PAID") {
    return { ok: false, reason: `결제가 완료되지 않았습니다 (상태: ${status})`, raw: body };
  }

  // 금액 위조 차단 — 우리가 계산한 금액과 1원이라도 다르면 받지 않습니다.
  const paid = Number(body?.amount?.total ?? body?.amount?.paid ?? 0);
  if (paid !== expectedAmount) {
    return {
      ok: false,
      reason: `결제 금액이 주문 금액과 다릅니다 (결제 ${paid}원 / 주문 ${expectedAmount}원)`,
      raw: body,
    };
  }

  return {
    ok: true,
    amount: paid,
    method: methodLabel(body?.method),
    receiptUrl: body?.receiptUrl ?? null,
    paidAt: body?.paidAt ?? new Date().toISOString(),
    raw: body,
  };
}

/** 전액 또는 부분 취소 */
export async function cancelPayment(
  paymentId: string,
  reason: string,
  amount?: number
): Promise<{ ok: boolean; message?: string }> {
  if (!PORTONE_API_SECRET) return { ok: false, message: "포트원 API 시크릿이 없습니다." };

  const { ok, body } = await portone(`/payments/${encodeURIComponent(paymentId)}/cancel`, {
    method: "POST",
    body: JSON.stringify(amount != null ? { reason, amount } : { reason }),
  });
  if (!ok) return { ok: false, message: body?.message || "취소에 실패했습니다." };
  return { ok: true };
}

function methodLabel(m: any): string | null {
  if (!m) return null;
  const t = String(m.type ?? "");
  if (t.includes("Card")) return "카드";
  if (t.includes("Transfer")) return "계좌이체";
  if (t.includes("VirtualAccount")) return "가상계좌";
  if (t.includes("EasyPay")) return m.provider ? `간편결제(${m.provider})` : "간편결제";
  if (t.includes("Mobile")) return "휴대폰";
  return t || null;
}

/**
 * 포트원 웹훅 서명 검증 (Standard Webhooks 규격).
 * 헤더 3개와 원문 바디를 그대로 넘겨야 합니다 — JSON.parse 하기 전 문자열입니다.
 */
export function verifyWebhook(
  rawBody: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null }
): boolean {
  if (!PORTONE_WEBHOOK_SECRET) return false;
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;

  // 재전송 공격 방지 — 5분보다 오래된 웹훅은 버립니다.
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return false;

  const secret = PORTONE_WEBHOOK_SECRET.startsWith("whsec_")
    ? PORTONE_WEBHOOK_SECRET.slice(6)
    : PORTONE_WEBHOOK_SECRET;

  let key: Buffer;
  try {
    key = Buffer.from(secret, "base64");
  } catch {
    return false;
  }

  const expected = createHmac("sha256", key)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest("base64");

  // "v1,xxxx v1,yyyy" 처럼 여러 개가 올 수 있습니다.
  return signature.split(" ").some((part) => {
    const sig = part.includes(",") ? part.split(",")[1] : part;
    if (!sig || sig.length !== expected.length) return false;
    try {
      return timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    } catch {
      return false;
    }
  });
}
