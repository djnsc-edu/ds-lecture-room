import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { db, USING_SUPABASE } from "./supabase";

/**
 * 수업 자료 파일 저장소 — 서버 전용.
 *
 * Supabase 를 쓸 때는 Storage 의 비공개 버킷(`materials`)에 넣고,
 * 학생에게는 자격 확인 후 몇 분짜리 서명 주소만 내줍니다 (`api/files/[id]`).
 * Supabase 키가 없으면 `.data/files/` 에 파일로 저장합니다 — `lib/supabase.ts` 와 같은 원리의 개발용 대체입니다.
 * 애플리케이션 코드는 이 세 함수만 부르고, 어느 쪽인지는 여기서만 갈립니다.
 */

export const BUCKET = "materials";
export const MAX_FILE_BYTES = 20 * 1024 * 1024; // Supabase 무료 플랜 파일당 50MB. 수업 자료엔 20MB 면 넉넉합니다.
const SIGNED_URL_SECONDS = 300;

/** 올릴 수 있는 확장자 → Content-Type. 이 밖의 파일은 거부합니다. */
export const ALLOWED_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  hwp: "application/x-hwp",
  hwpx: "application/hwp+zip",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain; charset=utf-8",
  zip: "application/zip",
};

export function extOf(name: string) {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim());
  return m ? m[1].toLowerCase() : "";
}

const LOCAL_DIR = join(process.cwd(), ".data", "files");

/** 파일을 저장합니다. path 는 버킷 안의 상대 경로 (예: lectures/<id>/<random>.pdf). */
export async function putFile(path: string, data: Uint8Array, contentType: string) {
  if (!USING_SUPABASE) {
    const full = join(LOCAL_DIR, path);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, data);
    return;
  }
  const upload = () =>
    db.storage.from(BUCKET).upload(path, data, { contentType, upsert: false });
  let { error } = await upload();
  if (error && /bucket not found/i.test(error.message ?? "")) {
    // 첫 업로드 때 버킷을 만듭니다. 비공개 버킷이라 주소를 알아도 서명 없이는 못 엽니다.
    await db.storage.createBucket(BUCKET, { public: false, fileSizeLimit: MAX_FILE_BYTES });
    ({ error } = await upload());
  }
  if (error) throw new Error(`파일 저장 실패: ${error.message}`);
}

export async function removeFile(path: string) {
  if (!USING_SUPABASE) {
    await rm(join(LOCAL_DIR, path), { force: true });
    return;
  }
  await db.storage.from(BUCKET).remove([path]);
}

export type OpenedFile =
  | { kind: "redirect"; url: string }
  | { kind: "stream"; body: Uint8Array; contentType: string };

/**
 * 자격이 확인된 요청에 파일을 내줍니다.
 * Supabase 면 몇 분짜리 서명 주소로 보내고, 로컬이면 파일 내용을 그대로 돌려줍니다.
 */
export async function openFile(path: string, downloadName: string, inline = false): Promise<OpenedFile | null> {
  if (!USING_SUPABASE) {
    try {
      const body = await readFile(join(LOCAL_DIR, path));
      return { kind: "stream", body, contentType: ALLOWED_TYPES[extOf(path)] ?? "application/octet-stream" };
    } catch {
      return null;
    }
  }
  // inline(썸네일 같은 이미지)은 다운로드 강제 없이 서명 주소만. 자료 내려받기는 download 로 파일명을 붙입니다.
  const { data, error } = await db.storage
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_SECONDS, inline ? {} : { download: downloadName });
  if (error || !data?.signedUrl) return null;
  return { kind: "redirect", url: data.signedUrl };
}
