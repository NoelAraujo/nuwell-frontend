#!/usr/bin/env bash
# Iniciador do Nuwell (Linux e macOS): instala, compila e abre o editor, tudo sozinho.
#   ./iniciar.sh                 # primeira vez: instala e compila; depois só abre
#   ./iniciar.sh --reconstruir   # recompila (use depois de atualizar o código)
#   PORT=5200 ./iniciar.sh       # outra porta (padrão 5190)
# Precisa do Node.js 24 ou superior: https://nodejs.org
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

# Alguns atalhos abrem o script sem carregar o perfil do shell, então o Node
# instalado pelo nvm pode não estar no PATH. Prefira a versão do projeto.
if [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  # shellcheck disable=SC1090
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  nvm use --silent >/dev/null 2>&1 || true
fi

PORT="${PORT:-5190}"
URL="http://127.0.0.1:${PORT}/"

if ! command -v node >/dev/null 2>&1; then
  echo "O Nuwell precisa do Node.js 24 ou superior. Instale em https://nodejs.org e rode este arquivo de novo." >&2
  exit 1
fi
VERSAO="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$VERSAO" -lt 24 ]; then
  echo "Seu Node.js é o $(node -v); o Nuwell precisa do 24 ou superior. Atualize em https://nodejs.org." >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "→ Instalando dependências (só na primeira vez)…"
  npm ci
fi
if [ "${1:-}" = "--reconstruir" ] || [ ! -f dist/index.html ]; then
  echo "→ Compilando o editor…"
  npm run build
fi

abrir() {
  for _ in $(seq 1 60); do
    if curl -fsS --max-time 1 "$URL" >/dev/null 2>&1; then
      if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true
      elif command -v open >/dev/null 2>&1; then open "$URL" >/dev/null 2>&1 || true
      fi
      return
    fi
    sleep 0.5
  done
}
abrir &

echo "→ Nuwell em ${URL}  (Ctrl+C para parar). Seus projetos ficam na pasta projetos/."
PORT="$PORT" exec npm run serve:local
