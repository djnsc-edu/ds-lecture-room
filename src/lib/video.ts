import type { VideoSource } from "./supabase";

/**
 * 영상 링크에서 썸네일(과 Vimeo 는 길이)을 서버에서 가져옵니다.
 *   YouTube: maxresdefault 가 있으면 그걸, 없으면 hqdefault (항상 존재).
 *   Vimeo:   oEmbed 로 썸네일·길이. (YouTube 길이는 API 키가 있어야 해서 지금은 직접 입력)
 * 실패해도 저장이 막히지 않게 null 로 돌려줍니다.
 */
export async function autoThumbnail(
  source: VideoSource,
  id: string
): Promise<{ thumbnail: string | null; durationSec: number | null }> {
  try {
    if (source === "youtube") {
      const maxres = `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
      const ok = await headOk(maxres);
      return {
        thumbnail: ok ? maxres : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        durationSec: null,
      };
    }
    const res = await fetch(
      `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${id}`)}`,
      { cache: "no-store" }
    );
    if (!res.ok) return { thumbnail: null, durationSec: null };
    const j = (await res.json()) as { thumbnail_url?: string; duration?: number };
    return {
      thumbnail: j.thumbnail_url ?? null,
      durationSec: typeof j.duration === "number" ? j.duration : null,
    };
  } catch {
    return { thumbnail: null, durationSec: null };
  }
}

async function headOk(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { method: "HEAD", cache: "no-store" });
    return r.ok;
  } catch {
    return false;
  }
}
