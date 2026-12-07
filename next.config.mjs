/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Cloud Run 컨테이너용 최소 런타임 번들(.next/standalone/server.js). Dockerfile 이 이걸 복사해 실행합니다.
  output: "standalone",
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
