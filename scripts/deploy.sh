#!/usr/bin/env bash
# 도성학원 강의실 → Google Cloud Run 배포 (class.djnsc.com 용)
#
# 준비물
#   - gcloud 로그인 + 프로젝트 설정 (gcloud config set project <PROJECT>)
#   - Docker 데몬 실행 중 (로컬 빌드)
#   - .env.local 에 운영 값이 채워져 있을 것
#
# 사용법:  bash scripts/deploy.sh
#
# 비밀키는 지금은 런타임 환경변수로 주입합니다. 운영을 조이려면 Secret Manager 로 옮기세요.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT="$(gcloud config get-value project 2>/dev/null)"
REGION="${REGION:-asia-northeast1}"  # 도쿄 (서울 asia-northeast3 은 커스텀 도메인 매핑 미지원)
REPO="web"                        # Artifact Registry 저장소
SERVICE="ds-lecture-room"
TAG="$(date +%Y%m%d-%H%M%S)"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/${REPO}/${SERVICE}:${TAG}"

echo "▶ 프로젝트: ${PROJECT}  리전: ${REGION}  이미지: ${IMAGE}"

# .env.local 로드 (주석·빈 줄 제외)
set -a; source <(grep -E '^[A-Z0-9_]+=' .env.local); set +a

# Artifact Registry 저장소 (없으면 생성) + docker 인증
gcloud artifacts repositories describe "$REPO" --location="$REGION" >/dev/null 2>&1 \
  || gcloud artifacts repositories create "$REPO" --repository-format=docker --location="$REGION"
gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet

# 이미지 빌드 — NEXT_PUBLIC_* 는 빌드 시점 인라인 (공개값)
docker build -t "$IMAGE" \
  --build-arg NEXT_PUBLIC_SUPABASE_URL="${NEXT_PUBLIC_SUPABASE_URL}" \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY="${NEXT_PUBLIC_SUPABASE_ANON_KEY}" \
  --build-arg NEXT_PUBLIC_ACADEMY_NAME="${NEXT_PUBLIC_ACADEMY_NAME:-도성학원}" \
  --build-arg NEXT_PUBLIC_PORTONE_STORE_ID="${NEXT_PUBLIC_PORTONE_STORE_ID:-}" \
  --build-arg NEXT_PUBLIC_PORTONE_CHANNEL_KEY="${NEXT_PUBLIC_PORTONE_CHANNEL_KEY:-}" \
  .
docker push "$IMAGE"

# 런타임 환경변수 (값에 콤마가 있어도 되도록 ^##^ 구분자 사용)
ENVS="^##^"
ENVS+="NEXT_PUBLIC_SUPABASE_URL=${NEXT_PUBLIC_SUPABASE_URL}"
ENVS+="##NEXT_PUBLIC_SUPABASE_ANON_KEY=${NEXT_PUBLIC_SUPABASE_ANON_KEY}"
ENVS+="##NEXT_PUBLIC_ACADEMY_NAME=${NEXT_PUBLIC_ACADEMY_NAME:-도성학원}"
ENVS+="##SUPABASE_SERVICE_ROLE_KEY=${SUPABASE_SERVICE_ROLE_KEY}"
ENVS+="##SESSION_SECRET=${SESSION_SECRET}"
ENVS+="##ADMIN_PASSWORD=${ADMIN_PASSWORD}"
ENVS+="##DATABASE_URL=${DATABASE_URL}"
ENVS+="##NEXT_PUBLIC_PORTONE_STORE_ID=${NEXT_PUBLIC_PORTONE_STORE_ID:-}"
ENVS+="##NEXT_PUBLIC_PORTONE_CHANNEL_KEY=${NEXT_PUBLIC_PORTONE_CHANNEL_KEY:-}"
ENVS+="##PORTONE_V2_API_SECRET=${PORTONE_V2_API_SECRET:-}"
ENVS+="##PORTONE_V2_WEBHOOK_SECRET=${PORTONE_V2_WEBHOOK_SECRET:-}"

gcloud run deploy "$SERVICE" \
  --image "$IMAGE" \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --port 8080 \
  --cpu 1 --memory 512Mi \
  --set-env-vars "$ENVS"

echo
echo "✅ 배포 완료. 서비스 URL:"
gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)'
echo
echo "다음 단계 — 커스텀 도메인 연결(class.djnsc.com):"
echo "  gcloud beta run domain-mappings create --service=${SERVICE} --domain=class.djnsc.com --region=${REGION}"
echo "  → 출력된 DNS 레코드(CNAME)를 djnsc.com DNS 에 추가하세요."
