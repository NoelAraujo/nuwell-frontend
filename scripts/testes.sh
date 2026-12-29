#!/usr/bin/env bash
# ENTRADA ÚNICA DOS TESTES. Não esquecer o systemd-run: não executar node --test diretamente.
# O wrapper aplica MemoryMax=4G à árvore inteira, sem swap; nunca há fallback desprotegido.
set -euo pipefail
cd "$(dirname "$0")/.."
# Sem argumentos: a suíte inteira, em lotes sequenciais (num cgroup só ela estoura o teto).
if [[ $# -eq 0 ]]; then
  exec bash scripts/testes-em-lotes.sh
fi
# Autorizado pelo usuário: paralelismo dentro do MESMO cgroup de 4 GiB.
# Use TEST_CONCURRENCY=2 para testes leves; navegadores pesados podem exigir 1.
concorrencia="${TEST_CONCURRENCY:-2}"
if [[ ! "$concorrencia" =~ ^[1-9][0-9]*$ ]]; then
  echo 'TEST_CONCURRENCY deve ser um inteiro positivo.' >&2; exit 2
fi
# O valor é centralizado na variável; preservar isolamento de processos.
for argumento in "$@"; do
  case "$argumento" in
    --test-concurrency*|--test-isolation*|--experimental-test-isolation*)
      echo 'Use TEST_CONCURRENCY para paralelismo; preserve o isolamento e o teto de 4 GiB.' >&2
      exit 2 ;;
  esac
done
# Com vários testes de navegador na mesma rodada, um Vite só serve a todos (menos tempo por arquivo).
compartilhado=()
navegadores=0
for argumento in "$@"; do
  if [[ "$argumento" == *browser*.test.mjs ]]; then navegadores=$((navegadores + 1)); fi
done
if ((navegadores > 1)); then
  compartilhado=(--test-global-setup=./scripts/lib/servidor-compartilhado.mjs)
fi
exec bash scripts/teste-memoria-limitada.sh node \
  --import ./scripts/exigir-limite-memoria.mjs --test --test-concurrency="$concorrencia" "${compartilhado[@]}" "$@"
