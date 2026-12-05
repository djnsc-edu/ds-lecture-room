"use client";

import { useEffect, useState } from "react";
import { askQuestion } from "./qna-actions";
import { fmtClock } from "@/lib/config";
import { POSITION_EVENT } from "./player-bus";

/**
 * 질문 입력칸. Player 가 알려 주는 현재 재생 위치를 받아서
 * "지금 보고 있는 시점"을 질문에 붙일 수 있게 합니다.
 */
export default function AskForm({ lectureId }: { lectureId: string }) {
  const [pos, setPos] = useState(0);
  const [withTime, setWithTime] = useState(true);
  const [isPrivate, setIsPrivate] = useState(false);

  useEffect(() => {
    const on = (e: Event) => {
      const sec = (e as CustomEvent<number>).detail;
      if (typeof sec === "number") setPos(sec);
    };
    window.addEventListener(POSITION_EVENT, on);
    return () => window.removeEventListener(POSITION_EVENT, on);
  }, []);

  const hasTime = pos >= 1;

  return (
    <form action={askQuestion} className="ask-form">
      <input type="hidden" name="lecture_id" value={lectureId} />
      <input type="hidden" name="at_sec" value={withTime && hasTime ? Math.floor(pos) : ""} />
      <textarea
        name="body"
        rows={3}
        placeholder="어느 부분이 이해가 안 됐는지 적어 주면 더 정확히 답해 줄 수 있어요."
        required
      />
      <div className="ask-opts">
        {hasTime ? (
          <label className="check">
            <input
              type="checkbox"
              checked={withTime}
              onChange={(e) => setWithTime(e.target.checked)}
            />
            지금 보는 시점 <b className="num">{fmtClock(pos)}</b> 함께 남기기
          </label>
        ) : (
          <span className="ask-hint">영상을 재생하면 보고 있는 시점을 함께 남길 수 있어요.</span>
        )}
        <label className="check">
          <input
            type="checkbox"
            name="is_private"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
          />
          선생님만 보기
        </label>
        <button className="btn" type="submit">질문 남기기</button>
      </div>
    </form>
  );
}
