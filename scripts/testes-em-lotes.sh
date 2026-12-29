#!/usr/bin/env bash
# Suíte inteira (`npm test` sem argumentos): lotes EM SEQUÊNCIA, um cgroup por lote.
# Cada lote passa por testes.sh, portanto tem o mesmo lock, teto de 4 GiB e timeout; nunca há
# dois lotes abertos. Num cgroup só, a suíte estoura o teto. Ver docs/TESTES-E-MEMORIA.md.
set -uo pipefail
cd "$(dirname "$0")/.."

# Um arquivo por vez: com 2, os lotes com navegador batem nos 4 GiB.
export TEST_CONCURRENCY="${TEST_CONCURRENCY:-1}"

unidade=() navegador=() sozinhos=()
for arquivo in scripts/testes/*.test.mjs; do
  case "$arquivo" in
    # Backend de verdade e salas de colaboração: longos, um por lote.
    *-real.test.mjs | scripts/testes/colaboracao-*) sozinhos+=("$arquivo") ;;
    *browser*) navegador+=("$arquivo") ;;
    *) unidade+=("$arquivo") ;;
  esac
done
# Cada grupo já reúne muitos casos numa sessão só.
sozinhos+=(scripts/grupos/*.test.mjs)

lote=0
falhas=()
rodar() {
  local codigo
  lote=$((lote + 1))
  echo "=== lote $lote: $* ==="
  while :; do
    bash scripts/testes.sh "$@"
    codigo=$?
    [[ $codigo == 75 ]] || break
    echo 'Outra verificação segura o lock; aguardando.'
    sleep 10
  done
  # Interrompido pelo usuário: não segue para o próximo lote.
  if ((codigo == 130 || codigo == 143)); then exit "$codigo"; fi
  if ((codigo != 0)); then falhas+=("lote $lote (código $codigo): $*"); fi
}

em_lotes() {
  local tamanho=$1
  shift
  while (($#)); do
    rodar "${@:1:tamanho}"
    shift $(($# < tamanho ? $# : tamanho))
  done
}

em_lotes 30 "${unidade[@]}"
em_lotes 4 "${navegador[@]}"
em_lotes 1 "${sozinhos[@]}"

echo "=== suíte: $lote lotes, ${#falhas[@]} com falha ==="
if ((${#falhas[@]})); then
  printf '%s\n' "${falhas[@]}"
  exit 1
fi
