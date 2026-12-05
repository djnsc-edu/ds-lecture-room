"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  orderNo: string;
  orderName: string;
  amount: number;
  buyerName: string;
  buyerPhone: string | null;
  /** 포트원 키가 다 들어와 있는지 — 아니면 테스트 승인 버튼으로 바뀝니다 */
  live: boolean;
  storeId: string;
  channelKey: string;
};

/**
 * 결제 버튼.
 *
 * 결제창이 성공을 돌려줘도 그대로 믿지 않습니다.
 * 반드시 /api/payments/complete 로 넘겨서 **서버가 포트원에 직접 조회**하고
 * 금액까지 대조한 뒤에야 수강이 열립니다.
 */
export default function PayBox({
  orderNo,
  orderName,
  amount,
  buyerName,
  buyerPhone,
  live,
  storeId,
  channelKey,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const finish = async (paymentId: string | null) => {
    const res = await fetch("/api/payments/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderNo, paymentId }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) {
      throw new Error(body.message || "결제 확인에 실패했습니다.");
    }
    router.push(`/orders?paid=${encodeURIComponent(orderNo)}`);
    router.refresh();
  };

  const pay = async () => {
    setErr(null);
    setBusy(true);
    try {
      if (!live) {
        // 테스트 모드 — 실제 결제창 없이 승인 처리합니다.
        await finish(null);
        return;
      }

      const PortOne = (await import("@portone/browser-sdk/v2")).default;
      const paymentId = `${orderNo}-${Date.now().toString(36)}`;

      const res = await PortOne.requestPayment({
        storeId,
        channelKey,
        paymentId,
        orderName,
        totalAmount: amount,
        currency: "CURRENCY_KRW" as any,
        payMethod: "CARD" as any,
        customer: {
          fullName: buyerName,
          ...(buyerPhone ? { phoneNumber: buyerPhone } : {}),
        },
        customData: { orderNo },
      });

      if (res?.code) {
        setErr(res.message || "결제가 취소되었습니다.");
        return;
      }
      await finish(paymentId);
    } catch (e: any) {
      setErr(e?.message || "결제 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!live && (
        <p className="testnote">
          <b>테스트 결제 모드</b>입니다. 포트원 키가 설정되지 않아 결제창 없이 바로 승인 처리하며,
          실제로 청구되는 금액은 없습니다.
        </p>
      )}

      <button className="btn block" type="button" onClick={pay} disabled={busy}>
        {busy ? "처리 중…" : !live ? "테스트로 결제 완료 처리" : `${amount.toLocaleString("ko-KR")}원 결제하기`}
      </button>

      {err && <p className="err" style={{ padding: "10px 0 0" }}>{err}</p>}
    </>
  );
}
