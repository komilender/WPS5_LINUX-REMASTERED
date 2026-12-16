#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "$0")/../.." && pwd -P)"
version="$(node -p "require('$repo_root/frontend/package.json').version")"
appimage="${1:-$repo_root/frontend/dist-electron/WPS5-${version}-x86_64.AppImage}"
output_dir="${WPS5_PACKAGE_OUTPUT_DIR:-$repo_root/frontend/dist-electron}"

if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+-[A-Za-z0-9.-]+$ ]]; then
  printf 'Versão de pré-lançamento inválida: %s\n' "$version" >&2
  exit 1
fi
if [[ ! -f "$appimage" || ! -r "$appimage" ]]; then
  printf 'AppImage do WPS5 não encontrado: %s\n' "$appimage" >&2
  exit 1
fi

stage="$(mktemp -d)"
trap 'rm -rf -- "$stage"' EXIT
mkdir -p "$stage/session"
install -m 0755 "$appimage" "$stage/WPS5.AppImage"
for file in \
  wps5-session \
  wps5-session-startup \
  wps5-lock \
  labwc-autostart \
  labwc-rc.xml \
  wps5-wayland.desktop; do
  install -m 0644 "$repo_root/packaging/arch/$file" "$stage/session/$file"
done
install -m 0755 "$repo_root/packaging/arch/install-wps5-console.sh" "$stage/install-wps5-console.sh"
install -m 0755 "$repo_root/packaging/arch/uninstall-wps5-console.sh" "$stage/uninstall-wps5-console.sh"
install -m 0755 "$repo_root/packaging/arch/wps5-console-login-mode" "$stage/wps5-console-login-mode"
install -m 0644 "$repo_root/frontend/assets/icons/logo.png" "$stage/logo.png"
install -m 0644 "$repo_root/packaging/arch/INSTALL-PT-BR.txt" "$stage/INSTALL-PT-BR.txt"
install -m 0644 "$repo_root/packaging/arch/INSTALL-EN.txt" "$stage/INSTALL-EN.txt"
install -m 0644 "$repo_root/packaging/arch/INSTALL-IT.txt" "$stage/INSTALL-IT.txt"

mkdir -p -- "$output_dir"
output="$output_dir/ZPS5-Console-Installer-${version}-x86_64.tar.gz"
tar -C "$stage" -czf "$output" .
printf 'Pacote instalador criado: %s\n' "$output"
