#!/usr/bin/env bash
# Gera o info-release.yml (texto humano, pt/en/es) a partir dos commits desde a
# tag anterior usando o OpenCode. Se o token/OpenCode falhar ou o resultado for
# inválido, mantém o info-release.yml já versionado no repositório (fallback).
#
# Uso: scripts/generate-release-info.sh vX.Y.Z
set -euo pipefail

tag="${1:?uso: $0 vX.Y.Z}"
version="${tag#v}"
fallback="$(mktemp)"
commits_file="$(mktemp)"
cleanup() { rm -f "$fallback" "$commits_file"; }
trap cleanup EXIT

if [ -f info-release.yml ]; then
  cp info-release.yml "$fallback"
fi

if [ -z "${OPENCODE_API_KEY:-}" ]; then
  echo "::warning::AI_TOKEN/OPENCODE_API_KEY não configurado; mantendo o info-release.yml do repositório."
  exit 0
fi

previous="$(git describe --tags --abbrev=0 "${tag}^" 2>/dev/null || true)"
if [ -n "$previous" ]; then
  {
    echo "Commits desde ${previous} até ${tag}:"
    git log --no-merges --pretty=format:'- %s%n%b' "${previous}..${tag}"
  } > "$commits_file"
else
  {
    echo "Commits até ${tag}:"
    git log --no-merges -n 150 --pretty=format:'- %s%n%b' "$tag"
  } > "$commits_file"
fi

model="${OPENCODE_MODEL:-opencode/deepseek-v4.1-flash-free}"

prompt="$(cat <<PROMPT
Você vai gerar o arquivo info-release.yml da versão ${version} do Vértice.
Leia o arquivo de commits anexado e o AGENTS.md do repositório.

Objetivo: traduzir as mudanças dos commits para linguagem humana, curta e sem
jargão técnico, exibida no modal "O que há de novo" do aplicativo.

Regras:
- Edite somente o arquivo info-release.yml na raiz do repositório.
- O arquivo deve ter exatamente este formato (YAML simples, sem blocos de código,
  sem Markdown e sem comentários):
  version: ${version}
  pt:
    - ...
  en:
    - ...
  es:
    - ...
- A versão deve ser ${version} (sem o "v").
- Escreva de 3 a 8 frases por idioma, cada uma em uma linha começando com "- ".
- Fale do benefício para quem usa o aplicativo, não de arquivos, funções,
  refatorações, testes, CI ou detalhes internos.
- Traduza naturalmente para inglês (en) e espanhol (es); não faça tradução
  literal.
- Baseie-se apenas nos commits fornecidos. Não invente funcionalidades.
- Se a release só tiver mudanças internas, escreva uma frase amigável sobre
  melhorias de estabilidade e correções.
- Não altere nenhum outro arquivo.
PROMPT
)"

if ! timeout 360 opencode run --standalone --auto --model "$model" \
  --file "$commits_file" "$prompt"; then
  echo "::warning::OpenCode falhou; mantendo o info-release.yml do repositório."
  [ -f "$fallback" ] && cp "$fallback" info-release.yml
  exit 0
fi

if ! node scripts/check-release-info.mjs "$tag"; then
  echo "::warning::info-release.yml gerado é inválido; restaurando a versão do repositório."
  [ -f "$fallback" ] && cp "$fallback" info-release.yml
fi
