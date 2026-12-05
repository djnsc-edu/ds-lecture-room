/**
 * Player 와 질문판 사이의 아주 작은 통로.
 * Player 는 재생 위치를 1초 단위로 알리고, 질문의 시점 표시를 누르면 그 지점으로 이동을 요청합니다.
 * 두 컴포넌트를 부모 상태로 묶지 않으려고 window 이벤트를 씁니다 — 질문판은 서버 컴포넌트라서.
 */
export const POSITION_EVENT = "ds:player-position";
export const SEEK_EVENT = "ds:player-seek";

export function announcePosition(sec: number) {
  window.dispatchEvent(new CustomEvent<number>(POSITION_EVENT, { detail: sec }));
}

export function requestSeek(sec: number) {
  window.dispatchEvent(new CustomEvent<number>(SEEK_EVENT, { detail: sec }));
}
