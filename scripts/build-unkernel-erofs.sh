#!/usr/bin/env bash
# Constrói a imagem Linux ARM64 (.erofs) do Nuwell para o unkernel com todos os compiladores.
# Roda em x86_64 via Podman/Docker usando `apk --arch aarch64` (sem precisar de qemu-user-static).
#
# Uso:
#   bash scripts/build-unkernel-erofs.sh [caminho-de-saida.erofs]
set -euo pipefail

OUT_FILE="${1:-/tmp/erofs-out/nuwell-compilers.erofs}"
OUT_DIR="$(dirname "$OUT_FILE")"
OUT_NAME="$(basename "$OUT_FILE")"
mkdir -p "$OUT_DIR"

ENGINE="podman"
if ! command -v podman >/dev/null 2>&1; then
  ENGINE="docker"
fi

echo "Construindo $OUT_FILE usando $ENGINE (Alpine edge aarch64 + Julia aarch64)..."

"$ENGINE" run --rm --platform linux/amd64 -v "$OUT_DIR:/out:Z" alpine:3.21 sh -euc '
  apk add -q erofs-utils curl tar

  mkdir -p /rootfs/etc/apk /rootfs/tmp /rootfs/proc /rootfs/sys /rootfs/dev \
           /rootfs/sbin /rootfs/usr/bin /rootfs/usr/lib /rootfs/usr/local/sbin /rootfs/usr/local/bin /rootfs/opt

  cat > /rootfs/etc/apk/repositories << "REPOS"
https://dl-cdn.alpinelinux.org/alpine/edge/main
https://dl-cdn.alpinelinux.org/alpine/edge/community
https://dl-cdn.alpinelinux.org/alpine/edge/testing
REPOS

  apk --arch aarch64 --root /rootfs --allow-untrusted add -U --initdb --no-scripts \
    alpine-base busybox-binsh ca-certificates-bundle \
    gcc g++ gfortran musl-dev \
    go rust \
    openjdk17-jdk \
    mono \
    ruby \
    php83 \
    R \
    octave \
    python3 nodejs \
    gcompat libstdc++

  # Symlinks do BusyBox (ignorados por --no-scripts)
  for cmd in sh ash ls cat mkdir rm cp mv echo printf grep sed awk head tail sort uniq wc tr cut dirname basename env chmod touch true false test "[" readlink uname pwd sleep kill ps mount umount find xargs which mktemp tee diff; do
    [ -e "/rootfs/bin/$cmd" ] || ln -sf /bin/busybox "/rootfs/bin/$cmd"
  done
  [ -e /rootfs/usr/bin/env ] || ln -sf /bin/busybox /rootfs/usr/bin/env
  [ -e /rootfs/sbin/init ] || ln -sf /bin/busybox /rootfs/sbin/init

  # Garantir php, java e javac no PATH padrão (/usr/bin)
  [ -e /rootfs/usr/bin/php ] || [ ! -e /rootfs/usr/bin/php83 ] || ln -sf /usr/bin/php83 /rootfs/usr/bin/php
  if [ -d /rootfs/usr/lib/jvm/java-17-openjdk/bin ]; then
    for tool in java javac; do
      [ -e "/rootfs/usr/bin/$tool" ] || ln -sf "/usr/lib/jvm/java-17-openjdk/bin/$tool" "/rootfs/usr/bin/$tool"
    done
  fi

  # Julia ARM64 oficial (binário pré-compilado aarch64)
  JULIA_VER="1.11.3"
  JULIA_URL="https://julialang-s3.julialang.org/bin/linux/aarch64/1.11/julia-${JULIA_VER}-linux-aarch64.tar.gz"
  echo "Baixando Julia ${JULIA_VER} (aarch64)..."
  curl -fsSL "$JULIA_URL" | tar -xz -C /rootfs/opt
  ln -sf "/opt/julia-${JULIA_VER}/bin/julia" /rootfs/usr/local/bin/julia

  # Init mínimo do unkernel (sobe o servidor de terminal kwbox no vsock)
  cat > /rootfs/usr/local/sbin/kw-init << "INIT"
#!/bin/sh
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export HOME=/root
export GOCACHE=/tmp/gocache
export GOPATH=/tmp/gopath
export TMPDIR=/tmp
/usr/bin/kwbox tty serve &
while true; do sleep 3600; done
INIT
  chmod +x /rootfs/usr/local/sbin/kw-init

  echo "nuwell" > /rootfs/usr/lib/kw-distro
  echo "nuwell-compilers-1" > /rootfs/usr/lib/kw-image

  # Limpar caches e docs para enxugar a imagem
  rm -rf /rootfs/var/cache/apk/* /rootfs/usr/share/doc/* /rootfs/usr/share/man/* /rootfs/opt/julia-*/share/doc/*

  echo "Gerando imagem EROFS (LABEL=kwroot)..."
  mkfs.erofs -L kwroot "/out/'"$OUT_NAME"'" /rootfs >/dev/null
  ls -lh "/out/'"$OUT_NAME"'"
'
