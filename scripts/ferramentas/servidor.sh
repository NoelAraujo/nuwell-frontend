#!/usr/bin/env bash
# Sobe, para e consulta o servidor do frontend (com Redis e backend).
#   ./scripts/ferramentas/servidor.sh                   # = start (sobe Redis, backend e frontend e abre o navegador)
#   ./scripts/ferramentas/servidor.sh stop | restart | status | logs [frontend|backend|redis|all]
#   PORT=5191 ./scripts/ferramentas/servidor.sh         # outra porta do frontend
#   BACKEND_PORT=3301 ./scripts/ferramentas/servidor.sh # outra porta do backend
#   REDIS_PORT=6381 ./scripts/ferramentas/servidor.sh   # outra porta do Redis
#   NO_OPEN=1 ./scripts/ferramentas/servidor.sh         # sem abrir o navegador
#   NO_BACKEND=1 ./scripts/ferramentas/servidor.sh      # somente o frontend (sem Redis nem backend)
set -euo pipefail

DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
ROOT_DIR="$(cd -- "$DIR/.." && pwd)"
BACKEND_DIR="${BACKEND_DIR:-$ROOT_DIR/nuwell-backend}"

PORT="${PORT:-5190}"
BACKEND_PORT="${BACKEND_PORT:-3300}"
REDIS_PORT="${REDIS_PORT:-6380}"

URL="http://127.0.0.1:${PORT}/"
HOMEPAGE_URL="http://127.0.0.1:${PORT}/homepage/"
BACKEND_URL="http://127.0.0.1:${BACKEND_PORT}"
BACKEND_HEALTH_URL="${BACKEND_URL}/health"
REDIS_URL="redis://127.0.0.1:${REDIS_PORT}"

TOKEN_SECRET="${V2_TOKEN_SECRET:-${TOKEN_SECRET:-dev-secret-token-123}}"
STORAGE_TYPE="${V2_STORAGE_TYPE:-${STORAGE_TYPE:-local}}"
CORS_ORIGIN="${CORS_ORIGIN:-http://127.0.0.1:${PORT},http://localhost:${PORT}}"
LESSONS_BASE_PATH="${V2_LESSONS_BASE_PATH:-${LESSONS_BASE_PATH:-$BACKEND_DIR/aula-exemplo}}"
DEBUG_MEDIA="${V2_DEBUG_MEDIA:-${DEBUG_MEDIA:-}}"

PID_FILE="/tmp/nuwell-frontend-${PORT}.pid"
LOG_FILE="/tmp/nuwell-frontend-${PORT}.log"
BACKEND_PID_FILE="/tmp/nuwell-frontend-backend-${BACKEND_PORT}.pid"
BACKEND_LOG_FILE="/tmp/nuwell-frontend-backend-${BACKEND_PORT}.log"
REDIS_PID_FILE="/tmp/nuwell-frontend-redis-${REDIS_PORT}.pid"
REDIS_LOG_FILE="/tmp/nuwell-frontend-redis-${REDIS_PORT}.log"

# O arquivo guarda DUAS linhas: o PID e o DIRETÓRIO que subiu o servidor.
# Só o PID não basta para saber se "já está rodando", por dois motivos que já
# aconteceram de verdade:
#   1. a pasta pode ser MOVIDA depois que o servidor subiu (foi o caso ao tirar
#      este projeto de `mockup/teste-UI-slides/`): o processo sobrevive ao `mv`,
#      o PID continua vivo, mas o servidor fica fantasma — responde em outra
#      porta ou devolve 404, porque o root do Vite virou um caminho inexistente;
#   2. o número do PID pode ser reciclado por outro programa.
# Guardar o diretório e compará-lo com este resolve os dois casos.
pid_de() { [[ -f "$1" ]] && head -n1 "$1" 2>/dev/null || true; }
dir_de() { [[ -f "$1" ]] && sed -n '2p' "$1" 2>/dev/null || true; }
pid_do_arquivo() { pid_de "$PID_FILE"; }
dir_do_arquivo() { dir_de "$PID_FILE"; }
pid_vivo() { [[ -n "${1:-}" ]] && kill -0 "$1" 2>/dev/null; }
responde_url() { curl -fsS --max-time 1 "$1" >/dev/null 2>&1; }
responde() { responde_url "$URL"; }
backend_responde() { responde_url "$BACKEND_HEALTH_URL"; }

redis_responde() {
  command -v redis-cli >/dev/null 2>&1 || return 1
  local pong
  pong="$(redis-cli --raw -h 127.0.0.1 -p "$REDIS_PORT" ping 2>/dev/null || true)"
  [[ "$pong" == "PONG" ]]
}

# Só mata o que parece ser um processo nosso: o PID pode ter sido reciclado.
parece_nosso() {
  local cmd
  cmd="$(tr '\0' ' ' <"/proc/$1/cmdline" 2>/dev/null || true)"
  [[ "$cmd" == *vite* || "$cmd" == *"npm run dev"* ]]
}

parece_backend() {
  local cmd
  cmd="$(tr '\0' ' ' <"/proc/$1/cmdline" 2>/dev/null || true)"
  [[ "$cmd" == *"src/index.js"* && "$cmd" == *node* ]]
}

parece_redis() {
  local cmd
  cmd="$(tr '\0' ' ' <"/proc/$1/cmdline" 2>/dev/null || true)"
  [[ "$cmd" == *redis-server* ]]
}

encerrar() {
  # O npm/backend/redis sobe como líder de grupo com `setsid`: encerra o grupo inteiro.
  kill -- "-$1" 2>/dev/null || kill "$1" 2>/dev/null || true
}

# "Rodando" = processo vivo E foi ESTE diretório que o subiu.
running() {
  local p
  p="$(pid_do_arquivo)"
  pid_vivo "$p" || return 1
  [[ "$(dir_do_arquivo)" == "$DIR" ]] && return 0
  # Arquivo no formato antigo (só o PID, sem o diretório): aceita só se a porta
  # responde e o processo parece um dev server — assim um servidor que já estava
  # no ar não é tratado como parado.
  [[ -z "$(dir_do_arquivo)" ]] && parece_nosso "$p" && responde
}

open_page() {
  [[ -n "${NO_OPEN:-}" ]] && return
  command -v xdg-open >/dev/null 2>&1 && xdg-open "$HOMEPAGE_URL" >/dev/null 2>&1 &
}

start_redis() {
  if redis_responde; then
    printf 'Redis já estava ativo em %s\n' "$REDIS_URL"
    return
  fi

  if ! command -v redis-server >/dev/null 2>&1; then
    printf 'redis-server não encontrado no PATH. Instale o Redis ou rode NO_BACKEND=1 %s.\n' "$0" >&2
    exit 1
  fi

  local antigo
  antigo="$(pid_de "$REDIS_PID_FILE")"
  if [[ -z "${SEM_ENCERRAR_PID_ANTIGO:-}" ]] && pid_vivo "$antigo" && parece_redis "$antigo"; then
    encerrar "$antigo"
    sleep 0.2
  fi
  rm -f "$REDIS_PID_FILE"

  setsid redis-server --port "$REDIS_PORT" --save "" --appendonly no >"$REDIS_LOG_FILE" 2>&1 </dev/null &
  local novo=$!
  printf '%s\n%s\n' "$novo" "$ROOT_DIR" >"$REDIS_PID_FILE"

  local limite=$((SECONDS + 10))
  if command -v redis-cli >/dev/null 2>&1; then
    until redis_responde; do
      if ! pid_vivo "$novo"; then
        rm -f "$REDIS_PID_FILE"
        printf 'O Redis não subiu:\n' >&2
        cat "$REDIS_LOG_FILE" >&2
        exit 1
      fi
      ((SECONDS >= limite)) && break
      sleep 0.2
    done
    if ! redis_responde; then
      printf 'O Redis subiu (pid %s), mas não respondeu em %s. Veja %s\n' "$novo" "$REDIS_URL" "$REDIS_LOG_FILE" >&2
      exit 1
    fi
  else
    sleep 0.5
  fi
  printf 'Redis em %s (pid %s)\n' "$REDIS_URL" "$novo"
}

start_backend() {
  if backend_responde; then
    printf 'Backend já estava ativo em %s\n' "$BACKEND_URL"
    return
  fi

  if [[ ! -d "$BACKEND_DIR" ]]; then
    printf 'Diretório do backend não encontrado em %s. Defina BACKEND_DIR ou rode NO_BACKEND=1 %s.\n' "$BACKEND_DIR" "$0" >&2
    exit 1
  fi

  if [[ ! -d "$BACKEND_DIR/node_modules" ]]; then
    printf 'Instalando dependências em %s...\n' "$BACKEND_DIR"
    npm --prefix "$BACKEND_DIR" install
  fi

  local antigo
  antigo="$(pid_de "$BACKEND_PID_FILE")"
  if [[ -z "${SEM_ENCERRAR_PID_ANTIGO:-}" ]] && pid_vivo "$antigo" && parece_backend "$antigo"; then
    encerrar "$antigo"
    sleep 0.2
  fi
  rm -f "$BACKEND_PID_FILE"

  (
    cd "$BACKEND_DIR"
    PORT="$BACKEND_PORT" \
    REDIS_URL="$REDIS_URL" \
    TOKEN_SECRET="$TOKEN_SECRET" \
    CORS_ORIGIN="$CORS_ORIGIN" \
    STORAGE_TYPE="$STORAGE_TYPE" \
    LESSONS_BASE_PATH="$LESSONS_BASE_PATH" \
    DEBUG_MEDIA="$DEBUG_MEDIA" \
    exec setsid node src/index.js
  ) >"$BACKEND_LOG_FILE" 2>&1 </dev/null &
  local novo=$!
  printf '%s\n%s\n' "$novo" "$BACKEND_DIR" >"$BACKEND_PID_FILE"

  local limite=$((SECONDS + 20))
  until backend_responde; do
    if ! pid_vivo "$novo"; then
      rm -f "$BACKEND_PID_FILE"
      printf 'O backend não subiu:\n' >&2
      cat "$BACKEND_LOG_FILE" >&2
      exit 1
    fi
    ((SECONDS >= limite)) && break
    sleep 0.2
  done
  if ! backend_responde; then
    printf 'O backend subiu (pid %s), mas não respondeu em %s. Veja %s\n' "$novo" "$BACKEND_HEALTH_URL" "$BACKEND_LOG_FILE" >&2
    exit 1
  fi
  printf 'Backend em %s (pid %s)\n' "$BACKEND_URL" "$novo"
}

stop_backend() {
  local p
  p="$(pid_de "$BACKEND_PID_FILE")"
  if pid_vivo "$p"; then
    if [[ "$(dir_de "$BACKEND_PID_FILE")" == "$BACKEND_DIR" ]] || parece_backend "$p"; then
      encerrar "$p"
      printf 'Backend da porta %s parado.\n' "$BACKEND_PORT"
    else
      printf 'PID %s do backend não parece ser o processo esperado; ignorando.\n' "$p" >&2
    fi
  fi
  rm -f "$BACKEND_PID_FILE"
}

stop_redis() {
  local p
  p="$(pid_de "$REDIS_PID_FILE")"
  if pid_vivo "$p"; then
    if parece_redis "$p"; then
      encerrar "$p"
      printf 'Redis da porta %s parado.\n' "$REDIS_PORT"
    else
      printf 'PID %s do Redis não parece ser redis-server; ignorando.\n' "$p" >&2
    fi
  fi
  rm -f "$REDIS_PID_FILE"
}

frontend_com_backend() {
  local env_str
  env_str="$(tr '\0' '\n' <"/proc/$1/environ" 2>/dev/null || true)"
  [[ "$env_str" == *"VITE_BACKEND_ENABLED=true"* ]]
}

start() {
  local p novo
  if [[ -z "${NO_BACKEND:-}" ]]; then
    start_redis
    start_backend
  fi

  if running; then
    p="$(pid_do_arquivo)"
    if [[ -z "${NO_BACKEND:-}" ]] && ! frontend_com_backend "$p"; then
      printf 'Frontend em execução (pid %s) estava sem backend habilitado; reiniciando...\n' "$p"
      encerrar "$p"
      sleep 0.3
      rm -f "$PID_FILE"
    else
      # O processo está vivo: pode ser um start/restart em sequência e ainda estar
      # subindo. Dá um tempo antes de dizer que não responde. O limite é de relógio
      # (e não de tentativas) porque cada `responde` custa 0,2 s com a porta fechada
      # e 1 s com o servidor travado — contar tentativas daria esperas bem diferentes.
      local limite=$((SECONDS + 20))
      until responde; do
        ((SECONDS >= limite)) && break
        sleep 0.2
      done
      if responde; then
        printf 'Já está rodando em %s (pid %s)\n' "$HOMEPAGE_URL" "$p"
        open_page
        return
      fi
      printf 'O servidor (pid %s) está vivo mas não responde em %s.\n' "$p" "$URL" >&2
      printf 'Veja "%s logs" ou rode "%s restart".\n' "$0" "$0" >&2
      exit 1
    fi
  fi

  # Registro apontando para outra pasta (pasta movida) ou para um PID morto.
  if [[ -f "$PID_FILE" ]]; then
    p="$(pid_do_arquivo)"
    if pid_vivo "$p"; then
      if parece_nosso "$p"; then
        printf 'Encerrando servidor fantasma (pid %s), que subiu de %s.\n' "$p" "$(dir_do_arquivo)" >&2
        encerrar "$p"
        sleep 0.3
      else
        printf 'PID %s do arquivo %s está vivo, mas não parece um dev server; ignorando.\n' "$p" "$PID_FILE" >&2
      fi
    fi
    rm -f "$PID_FILE"
  fi

  # Porta ocupada por algo que não é o nosso servidor (ex.: `npm run dev` na mão):
  # o Vite usa strictPort e falharia com uma mensagem confusa.
  if responde; then
    printf 'A porta %s já responde, mas não foi este script que subiu o servidor.\n' "$PORT" >&2
    printf 'Libere a porta ou use outro PORT (ex.: PORT=5192 %s).\n' "$0" >&2
    exit 1
  fi

  if [[ ! -d "$DIR/node_modules" ]]; then
    printf 'Dependências ausentes. Rode "npm install" em %s\n' "$DIR" >&2
    exit 1
  fi

  if [[ -z "${NO_BACKEND:-}" ]]; then
    PORT="$PORT" \
    VITE_BACKEND_ENABLED="${VITE_BACKEND_ENABLED:-true}" \
    NUWELL_BACKEND_PROXY="${NUWELL_BACKEND_PROXY:-$BACKEND_URL}" \
    setsid npm --prefix "$DIR" run dev >"$LOG_FILE" 2>&1 </dev/null &
  else
    PORT="$PORT" setsid npm --prefix "$DIR" run dev >"$LOG_FILE" 2>&1 </dev/null &
  fi
  novo=$!
  printf '%s\n%s\n' "$novo" "$DIR" >"$PID_FILE"
  # Limite de relógio (20 s), como no bloco acima: se o processo morrer antes,
  # a falha é reportada na hora com o log.
  local limite=$((SECONDS + 20))
  until responde; do
    if ! pid_vivo "$novo"; then
      rm -f "$PID_FILE"
      printf 'O servidor não subiu:\n' >&2
      cat "$LOG_FILE" >&2
      exit 1
    fi
    ((SECONDS >= limite)) && break
    sleep 0.2
  done
  if responde; then
    printf 'Novo frontend em %s\n' "$HOMEPAGE_URL"
    open_page
    return
  fi
  printf 'O servidor subiu, mas não respondeu. Veja %s\n' "$LOG_FILE" >&2
  exit 1
}

stop() {
  local p
  p="$(pid_do_arquivo)"
  if pid_vivo "$p"; then
    if [[ "$(dir_do_arquivo)" == "$DIR" ]] || parece_nosso "$p"; then
      encerrar "$p"
      printf 'Servidor da porta %s parado.\n' "$PORT"
    else
      printf 'PID %s está vivo mas não parece um dev server; não mexi nele.\n' "$p" >&2
    fi
  else
    printf 'Nada rodando na porta %s.\n' "$PORT"
  fi
  rm -f "$PID_FILE"
  stop_backend
  stop_redis
}

show_status() {
  local ok=0
  if running; then
    if responde; then
      printf 'Frontend: rodando em %s (pid %s)\n' "$URL" "$(pid_do_arquivo)"
    else
      printf 'Frontend: processo vivo (pid %s), mas %s não responde. Rode "%s restart".\n' \
        "$(pid_do_arquivo)" "$URL" "$0" >&2
      ok=1
    fi
  else
    local p
    p="$(pid_do_arquivo)"
    if pid_vivo "$p" && [[ -n "$(dir_do_arquivo)" && "$(dir_do_arquivo)" != "$DIR" ]]; then
      printf 'Frontend: parado aqui, mas há um servidor fantasma (pid %s) que subiu de %s. Rode "%s start".\n' \
        "$p" "$(dir_do_arquivo)" "$0" >&2
    else
      printf 'Frontend: parado.\n'
    fi
    ok=1
  fi

  if backend_responde; then
    printf 'Backend:  rodando em %s (pid %s)\n' "$BACKEND_URL" "$(pid_de "$BACKEND_PID_FILE" | sed 's/^$/externo/')"
  else
    printf 'Backend:  parado (%s).\n' "$BACKEND_URL"
  fi

  if redis_responde; then
    printf 'Redis:    rodando em %s (pid %s)\n' "$REDIS_URL" "$(pid_de "$REDIS_PID_FILE" | sed 's/^$/externo/')"
  else
    printf 'Redis:    parado (%s).\n' "$REDIS_URL"
  fi

  return "$ok"
}

case "${1:-start}" in
  start) start ;;
  start-backend) SEM_ENCERRAR_PID_ANTIGO=1; start_redis; start_backend ;;
  stop) stop ;;
  restart) stop; start ;;
  status) show_status ;;
  logs)
    case "${2:-frontend}" in
      frontend) tail -f "$LOG_FILE" ;;
      backend) tail -f "$BACKEND_LOG_FILE" ;;
      redis) tail -f "$REDIS_LOG_FILE" ;;
      all) tail -f "$LOG_FILE" "$BACKEND_LOG_FILE" "$REDIS_LOG_FILE" ;;
      *) printf 'Uso: %s logs [frontend|backend|redis|all]\n' "$0" >&2; exit 2 ;;
    esac
    ;;
  *) printf 'Uso: %s [start|stop|restart|status|logs [frontend|backend|redis|all]]\n' "$0" >&2; exit 2 ;;
esac
