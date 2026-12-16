#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "$0")/../.." && pwd -P)"
temporary_dir="$(mktemp -d)"
trap 'rm -rf -- "$temporary_dir"' EXIT

printf '#!/bin/sh\nexit 0\n' >"$temporary_dir/fake-appimage"
chmod 0755 "$temporary_dir/fake-appimage"
WPS5_PACKAGE_OUTPUT_DIR="$temporary_dir/output" \
  "$repo_root/packaging/arch/build-console-installer.sh" "$temporary_dir/fake-appimage"

package="$temporary_dir/output/ZPS5-Console-Installer-$(node -p "require('$repo_root/frontend/package.json').version")-x86_64.tar.gz"
tar -tzf "$package" >"$temporary_dir/contents"
for required in \
  ./WPS5.AppImage \
  ./install-wps5-console.sh \
  ./uninstall-wps5-console.sh \
  ./wps5-console-login-mode \
  ./session/wps5-session \
  ./session/wps5-wayland.desktop \
  ./logo.png \
  ./INSTALL-PT-BR.txt \
  ./INSTALL-EN.txt \
  ./INSTALL-IT.txt; do
  grep -Fxq "$required" "$temporary_dir/contents"
done

mkdir -p "$temporary_dir/root/var/lib/wps5-console-installer" "$temporary_dir/root/etc/sddm.conf.d"
state_dir="$temporary_dir/root/var/lib/wps5-console-installer"
printf 'alice\n' >"$state_dir/user"
touch "$state_dir/installed"
printf 'present\n' >"$state_dir/previous-sddm-autologin-state"
printf '[Autologin]\nUser=olduser\nSession=old.desktop\n' \
  >"$state_dir/previous-sddm-autologin"
WPS5_TEST_ROOT="$temporary_dir/root" \
  "$repo_root/packaging/arch/wps5-console-login-mode" auto
grep -Fxq 'User=alice' "$temporary_dir/root/etc/sddm.conf.d/99-wps5-console.conf"
grep -Fxq 'Session=wps5.desktop' "$temporary_dir/root/etc/sddm.conf.d/99-wps5-console.conf"
WPS5_TEST_ROOT="$temporary_dir/root" \
  "$repo_root/packaging/arch/wps5-console-login-mode" manual
cmp "$state_dir/previous-sddm-autologin" \
  "$temporary_dir/root/etc/sddm.conf.d/99-wps5-console.conf"
printf 'absent\n' >"$state_dir/previous-sddm-autologin-state"
WPS5_TEST_ROOT="$temporary_dir/root" \
  "$repo_root/packaging/arch/wps5-console-login-mode" auto
WPS5_TEST_ROOT="$temporary_dir/root" \
  "$repo_root/packaging/arch/wps5-console-login-mode" manual
if [[ -e "$temporary_dir/root/etc/sddm.conf.d/99-wps5-console.conf" ]]; then
  printf 'Login mode did not remove the generated SDDM config.\n' >&2
  exit 1
fi

printf 'Console installer bundle test passed.\n'
