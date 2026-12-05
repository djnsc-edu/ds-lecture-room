"use client";

import { useState } from "react";

export type KakaoRow = {
  id: string;
  name: string;
  /** 학부모 열람 링크. 발급돼 있으면 문구 끝에 붙입니다 */
  reportUrl?: string | null;
  items: { no: number; title: string; pct: number }[];
};

export default function KakaoPanel({
  rows,
  academy,
  teacher,
}: {
  rows: KakaoRow[];
  academy: string;
  /** 보내는 선생님 이름. 마스터 세션이면 null → 학원 이름으로만 */
  teacher?: string | null;
}) {
  const [i, setI] = useState(0);
  const [copied, setCopied] = useState(false);

  if (rows.length === 0) {
    return <p className="empty">모든 학생이 배정된 영상을 다 봤습니다.</p>;
  }

  const s = rows[Math.min(i, rows.length - 1)];
  const nick = s.name.length > 1 ? s.name.slice(1) : s.name;
  const lines = s.items
    .map((it) => {
      const state = it.pct >= 90 ? "시청 완료" : it.pct > 0 ? `${it.pct}%까지 시청` : "아직 시청 전";
      return `${it.no}. ${it.no}회차 ${it.title} — ${state}`;
    })
    .join("\n");
  const left = s.items.filter((it) => it.pct < 90).map((it) => `${it.no}회차`).join(", ");

  const who = teacher ? `${academy} ${teacher} 선생님` : academy;
  const text = `어머님 안녕하세요, ${who}입니다 😊
한 주 아이 챙기시느라 고생 많으셨습니다.

${nick}이 수업 녹화 시청 현황 안내드립니다.

${lines}
${left ? `\n다음 수업 전까지 ${left}만 마무리하면 진도 그대로 따라올 수 있습니다. ${nick}이한테도 제가 따로 이야기해 두겠습니다 ^^\n` : ""}${s.reportUrl ? `\n출석·성적·시청 현황은 여기서 언제든 보실 수 있습니다 😊\n${s.reportUrl}\n` : ""}
늘 관심 갖고 챙겨주셔서 감사합니다. 오늘도 행복한 하루 보내세요!`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* 클립보드 권한이 없으면 직접 복사하시면 됩니다 */
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <>
      <div className="pick">
        {rows.map((r, idx) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={idx === i}
            onClick={() => setI(idx)}
          >
            {r.name}
          </button>
        ))}
      </div>

      <div className="kakao">{text}</div>

      <div className="copy-row">
        <button className="btn" type="button" onClick={copy}>
          카카오톡용으로 복사
        </button>
        <span style={{ fontSize: 14.5, color: "var(--accent)", opacity: copied ? 1 : 0, transition: "opacity .2s" }}>
          복사했습니다
        </span>
      </div>
    </>
  );
}
