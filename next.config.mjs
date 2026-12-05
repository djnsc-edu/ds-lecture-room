/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Next.js가 CLAUDE.md / AGENTS.md 를 자동 생성·덮어쓰지 않도록 끕니다.
  // 이 프로젝트의 CLAUDE.md 는 직접 작성한 프로젝트 컨텍스트입니다.
  agentRules: false,
  experimental: {
    // 수업 자료 업로드가 서버 액션(폼)으로 들어옵니다. 기본 1MB 로는 PDF 한 장도 안 들어갑니다.
    // lib/storage.ts 의 MAX_FILE_BYTES(20MB) + multipart 여유분.
    serverActions: { bodySizeLimit: "22mb" },
  },
};

export default nextConfig;
