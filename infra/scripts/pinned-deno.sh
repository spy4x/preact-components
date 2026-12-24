#!/usr/bin/env bash
# Runs a command on the Deno version CI pins, so local checks format and lint like CI:
# pinned-deno.sh <command> [args...]. The version is the first `denoland/deno:<X.Y.Z>` image in
# `.woodpecker/woodpecker.yml`, and its SHA-256 checksum is the first
# `<64-hex>  /woodpecker/deno.zip` line there. When the host Deno is that version (CI), or no
# version or no `deno` is found, the command runs plainly. Otherwise the pinned binary, downloaded
# once into `${XDG_CACHE_HOME:-~/.cache}/deno-pinned/<version>/`, goes first on PATH, so
# `deno task` and every nested `deno` use it. When no checksum is present, the platform is not
# `Linux x86_64` (the archive the checksum covers), or the download or checksum check fails, the
# command runs on the host Deno. Either way the command's exit code is pinned-deno.sh's.
set -euo pipefail

pipeline=$(dirname "$0")/../../.woodpecker/woodpecker.yml
pinned=$(grep -o -m1 'denoland/deno:[0-9]*\.[0-9]*\.[0-9]*' "$pipeline" 2>/dev/null | cut -d: -f2 || true)
if [ -z "$pinned" ] || ! command -v deno >/dev/null; then
  exec "$@"
fi
host=$(deno --version 2>/dev/null | awk 'NR == 1 { print $2 }' || true)
if [ "$host" = "$pinned" ]; then
  exec "$@"
fi

dir=${XDG_CACHE_HOME:-$HOME/.cache}/deno-pinned/$pinned
if [ ! -x "$dir/deno" ]; then
  checksum=$(
    grep -oE -m1 '[0-9a-f]{64}[[:space:]]+/woodpecker/deno\.zip' "$pipeline" 2>/dev/null |
      awk '{ print $1 }' || true
  )
  if [ -z "$checksum" ]; then
    echo "pinned-deno.sh: no SHA-256 checksum for /woodpecker/deno.zip in $pipeline;" \
      "refusing to download Deno $pinned, running on host Deno $host" >&2
    exec "$@"
  fi
  platform=$(uname -sm 2>/dev/null || echo unknown)
  if [ "$platform" != "Linux x86_64" ]; then
    echo "pinned-deno.sh: checksum in $pipeline is for Linux x86_64, not $platform;" \
      "refusing to download Deno $pinned, running on host Deno $host" >&2
    exec "$@"
  fi
  mkdir -p "$dir"
  # A per-process name, moved into place only when complete, so a concurrent run never executes a
  # half-written binary.
  part=$dir/deno.part.$$
  if err=$(timeout 300 deno upgrade --quiet --version "$pinned" --checksum "$checksum" --output "$part" 2>&1) &&
    [ -x "$part" ]; then
    mv -f "$part" "$dir/deno"
  else
    find "$part" -delete 2>/dev/null || true
    reason=$(printf '%s\n' "$err" | awk 'NF { $1 = $1; printf "%s%s", (n++ ? " " : ""), $0 }')
    echo "pinned-deno.sh: could not download Deno $pinned (CI's version), running on host Deno" \
      "$host: $reason" >&2
    exec "$@"
  fi
fi
echo "pinned-deno.sh: host Deno $host differs from CI's $pinned; running on $dir/deno" >&2
export PATH="$dir:$PATH"
exec "$@"
