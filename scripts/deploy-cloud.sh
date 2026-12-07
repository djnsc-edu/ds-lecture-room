#!/usr/bin/env bash
# 도성학원 강의실 → Cloud Run 배포 (로컬 Docker 불필요, Cloud Build 사용).
#
# 준비물
#   - 프로젝트에 결제 계정 연결 (필수! 안 되어 있으면 API 활성화부터 막힌다)
#   - gcloud 로그인 + 프로젝트 설정
#   - .env.local 에 운영 값
#
# 사용법:  bash scripts/deploy-cloud.sh
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT="$(gcloud config get-value project 2>/dev/null)"
REGION="${REGION:-asia-northeast1}"  # 도쿄 (서울 asia-northeast3 은 커스텀 도메인 매핑 미지원이라 도쿄 사용)
REPO="web"
SERVICE="ds-lecture-room"
TAG="$(date +%Y%m%d-%H%M%S)"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/${REPO}/${SERVICE}:${TAG}"

echo "▶ 프로젝트: ${PROJECT}  리전: ${REGION}  이미지: ${IMAGE}"

set -a; source <(grep -E '^[A-Z0-9_]+=' .env.local); set +a

echo "▶ API 활성화 확인"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

echo "▶ Artifact Registry 저장소"
gcloud artifacts repositories describe "$REPO" --location="$REGION" >/dev/null 2>&1 \
  || gcloud artifacts repositories create "$REPO" --repository-format=docker --location="$REGION"

echo "▶ Cloud Build 로 이미지 빌드·푸시 (수 분 소요)"
gcloud builds submit --config cloudbuild.yaml \
  --substitutions="_IMAGE=${IMAGE},_SUPABASE_URL=${NEXT_PUBLIC_SUPABASE_URL},_ANON_KEY=${NEXT_PUBLIC_SUPABASE_ANON_KEY},_ACADEMY=${NEXT_PUBLIC_ACADEMY_NAME:-도성학원},_PORTONE_STORE=${NEXT_PUBLIC_PORTONE_STORE_ID:-},_PORTONE_CHANNEL=${NEXT_PUBLIC_PORTONE_CHANNEL_KEY:-}"

echo "▶ Cloud Run 배포"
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
  --port 8080 --cpu 1 --memory 512Mi \
  --set-env-vars "$ENVS"

echo
echo "✅ 배포 완료. URL:"
gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)'
echo "커스텀 도메인: gcloud beta run domain-mappings create --service=${SERVICE} --domain=class.djnsc.com --region=${REGION}"
