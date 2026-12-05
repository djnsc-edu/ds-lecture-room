"use client";

import { fmtClock } from "@/lib/config";
import { requestSeek } from "./player-bus";

/** 질문에 붙은 영상 시점. 누르면 플레이어가 그 지점으로 이동합니다. */
export default function SeekChip({ sec }: { sec: number }) {
  return (
    <button
      type="button"
      className="qna-at num"
      title="이 지점으로 이동"
      onClick={() => {
        requestSeek(sec);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }}
    >
      ▶ {fmtClock(sec)}
    </button>
  );
}
