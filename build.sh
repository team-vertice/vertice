#!/usr/bin/env bash
# Exporta diretamente no formato Docker; "docker save" pode gerar um tar OCI
# híbrido que o importador do Portainer interpreta como contendo várias imagens.
set -euo pipefail

VERSION="$(node -p "JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).version")"
OUT="vertice-server-${VERSION}.tar"

REVISION="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"

sudo docker buildx build \
  --provenance=false \
  --output "type=docker,dest=${OUT}" \
  --tag vertice-server:latest \
  --label "org.opencontainers.image.version=${VERSION}" \
  --label "org.opencontainers.image.revision=${REVISION}" \
  --label "org.vertice.admin-build=2026-11-25-live1" \
  .

sudo chown "$(id -u):$(id -g)" "${OUT}"

echo
echo "Built: ${OUT}"
echo "Image: vertice-server:latest (version ${VERSION}, revision ${REVISION})"
echo
echo "Deploy on the server:"
echo "  docker load -i ${OUT}"
echo "  docker compose up -d --force-recreate"
echo
echo "Check the admin build:"
echo "  curl -I http://<host>:<admin-port>/   # expect X-Vertice-Admin-Build: 2026-11-25-live1"
