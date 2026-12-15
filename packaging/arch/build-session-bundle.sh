#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "$0")/../.." && pwd -P)"
version="$(node -p "require('$repo_root/frontend/package.json').version")"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+-[A-Za-z0-9.-]+$ ]]; then
  printf 'Versão de pré-lançamento inválida: %s\n' "$version" >&2
  exit 1
fi

output_dir="$repo_root/frontend/dist-electron"
output="$output_dir/WPS5-Arch-Session-${version}.tar.gz"
mkdir -p -- "$output_dir"
tar -C "$repo_root" -czf "$output" packaging/arch frontend/assets/icons/logo.png
printf 'Pacote de sessão criado: %s\n' "$output"
