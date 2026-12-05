"use client";

import { useEffect, useRef, useState } from "react";
import VimeoPlayer from "@vimeo/player";
import { SEEK_EVENT, announcePosition } from "./player-bus";

type Props = {
  lectureId: string;
  /** "vimeo" | "youtube" */
  source: "vimeo" | "youtube";
  videoId: string;
  /** 화면에 떠다닐 문구 — 보통 "이름 · 전화뒷자리" */
  watermark: string;
  /** 이어보기 지점 (초) */
  startAt: number;
};

/** YouTube IFrame API를 한 번만 불러옵니다. */
function loadYouTubeApi(): Promise<any> {
  const w = window as any;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  return new Promise((resolve) => {
    const previous = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(w.YT);
    };
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    }
  });
}

export default function Player({ lectureId, source, videoId, watermark, startAt }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const pending = useRef(0); // 아직 서버에 보내지 않은 시청 시간(초)
  const position = useRef(startAt);
  const seek = useRef<(sec: number) => void>(() => {});
  const [wm, setWm] = useState({ top: 14, left: 9 });

  useEffect(() => {
    const el = box.current;
    if (!el) return;

    let disposed = false;
    let tick: ReturnType<typeof setInterval> | null = null;
    let destroy = () => {};

    const startTick = () => {
      if (!tick) tick = setInterval(() => { pending.current += 1; }, 1000);
    };
    const stopTick = () => {
      if (tick) { clearInterval(tick); tick = null; }
    };

    // 실제로 재생된 시간만 누적합니다.
    // 스크러버를 끝으로 끌어도 시청 시간은 올라가지 않습니다.
    const save = (beacon = false) => {
      const delta = pending.current;
      if (delta <= 0) return;
      pending.current = 0;
      const body = JSON.stringify({
        lectureId,
        delta,
        position: Math.floor(position.current),
      });
      if (beacon && navigator.sendBeacon) {
        navigator.sendBeacon("/api/progress", new Blob([body], { type: "application/json" }));
        return;
      }
      fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => {
        pending.current += delta; // 실패하면 다음 저장에 다시 시도
      });
    };

    if (source === "vimeo") {
      const p = new VimeoPlayer(el, {
        id: Number(videoId),
        responsive: true,
        speed: true,
        playsinline: true,
        title: false,
        byline: false,
        portrait: false,
      });
      p.on("play", startTick);
      p.on("pause", () => { stopTick(); save(); });
      p.on("ended", () => { stopTick(); save(); });
      let lastWhole = -1;
      p.on("timeupdate", (d: { seconds: number }) => {
        position.current = d.seconds;
        const whole = Math.floor(d.seconds);
        if (whole !== lastWhole) { lastWhole = whole; announcePosition(whole); }
      });
      seek.current = (sec) => { p.setCurrentTime(sec).then(() => p.play()).catch(() => {}); };
      if (startAt > 5) p.setCurrentTime(startAt).catch(() => {});
      destroy = () => { p.destroy().catch(() => {}); };
    } else {
      const holder = document.createElement("div");
      holder.style.position = "absolute";
      holder.style.inset = "0";
      el.appendChild(holder);

      let posTimer: ReturnType<typeof setInterval> | null = null;

      loadYouTubeApi().then((YT) => {
        if (disposed) return;
        const p = new YT.Player(holder, {
          videoId,
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            start: Math.floor(startAt),
          },
          events: {
            onStateChange: (e: { data: number }) => {
              if (e.data === 1) startTick();
              else stopTick();
              if (e.data === 0 || e.data === 2) save();
            },
          },
        });
        posTimer = setInterval(() => {
          if (typeof p.getCurrentTime === "function") {
            position.current = p.getCurrentTime() || position.current;
            announcePosition(Math.floor(position.current));
          }
        }, 1000);
        seek.current = (sec) => { p.seekTo?.(sec, true); p.playVideo?.(); };
        destroy = () => {
          if (posTimer) clearInterval(posTimer);
          p.destroy?.();
        };
      });
    }

    const saver = setInterval(() => save(), 10_000);

    // 워터마크를 4분마다 옮깁니다 — 한 자리를 가리고 촬영하는 걸 막습니다.
    const drift = setInterval(() => {
      setWm({ top: 8 + Math.random() * 74, left: 6 + Math.random() * 62 });
    }, 4 * 60 * 1000);

    const onVisibility = () => {
      if (document.visibilityState === "hidden") { stopTick(); save(true); }
    };
    const onLeave = () => save(true);
    // 질문판의 시점 표시를 누르면 그 지점으로 이동합니다. 시청 시간 집계와는 무관합니다.
    const onSeek = (e: Event) => {
      const sec = (e as CustomEvent<number>).detail;
      if (typeof sec === "number" && sec >= 0) seek.current(sec);
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onLeave);
    window.addEventListener(SEEK_EVENT, onSeek);

    return () => {
      disposed = true;
      stopTick();
      clearInterval(saver);
      clearInterval(drift);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener(SEEK_EVENT, onSeek);
      seek.current = () => {};
      save(true);
      destroy();
    };
  }, [lectureId, source, videoId, startAt]);

  return (
    <div className="stage">
      <div ref={box} style={{ position: "absolute", inset: 0 }} />
      <span className="wm" style={{ top: `${wm.top}%`, left: `${wm.left}%` }}>
        {watermark}
      </span>
      <span className="wm" style={{ top: `${94 - wm.top}%`, left: `${88 - wm.left}%` }}>
        {watermark}
      </span>
    </div>
  );
}
