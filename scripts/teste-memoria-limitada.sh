#!/usr/bin/env bash
# NÃO REMOVER systemd-run nem criar fallback: o PC já travou duas vezes.
# Entrada dos testes: scripts/testes.sh. Documentação: docs/TESTES-E-MEMORIA.md.
# Limita toda a árvore (Node, Vite e Chrome), sem swap; falha se cgroup não estiver disponível.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# -eq 0 ]]; then
  exec bash scripts/testes.sh
fi
# Reentrada (ex.: wrapper -> npm run check) só reaproveita um cgroup verificado.
if [[ "${NUWELL_TEST_MEMORY_LIMITED:-}" == 1 ]]; then
  node --import ./scripts/exigir-limite-memoria.mjs -e ''
  exec "$@"
fi
# Um único grupo de verificação por usuário; agentes paralelos não somam tetos de 4 GiB.
# flock fica vivo enquanto systemd-run --wait aguarda todos os filhos.
# systemd-run não herda o ambiente: repassa a flag de autorização das atividades
# para que `ACTIVITY_AUTH=enforce npm test` chegue de fato ao backend.
setenvs=(--setenv="PATH=$PATH")
if [[ -n "${ACTIVITY_AUTH:-}" ]]; then
  setenvs+=(--setenv="ACTIVITY_AUTH=$ACTIVITY_AUTH")
fi
exec flock --nonblock --conflict-exit-code 75 --verbose \
  "${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/nuwell-test-memory.lock" \
  systemd-run --user --wait --pipe --collect \
  -p "MemoryMax=${TEST_MEMORY_MAX:-4G}" \
  -p MemorySwapMax=0 -p OOMPolicy=kill \
  -p "RuntimeMaxSec=${TEST_TIMEOUT_SEC:-300}" \
  --working-directory="$PWD" "${setenvs[@]}" \
  /usr/bin/env NUWELL_TEST_MEMORY_LIMITED=1 "NODE_OPTIONS=--max-old-space-size=${TEST_NODE_HEAP_MB:-1536}" "$@"
