#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "$0")/../.." && pwd -P)"
package_json="$repo_root/frontend/package.json"
version="$(node -p "require('$package_json').version")"
appimage="${1:-$repo_root/frontend/dist-electron/WPS5-${version}-x86_64.AppImage}"
profile_source="/usr/share/archiso/configs/releng"
output_dir="$repo_root/frontend/dist-electron"
work_dir="${ZPS5_ARCHISO_WORK_DIR:-/var/tmp/zps5-archiso-work}"
profile_dir="$(mktemp -d /var/tmp/zps5-archiso-profile.XXXXXX)"
trap 'rm -rf -- "$profile_dir"' EXIT

if [[ ! -r /etc/os-release ]] || ! grep -Eq '^ID="?arch"?$' /etc/os-release; then
  printf 'A ISO ZPS5 deve ser compilada em um Arch Linux atualizado.\n' >&2
  exit 1
fi
if (( EUID != 0 )); then
  printf 'Execute este script como root no Arch Linux: sudo %q [WPS5.AppImage]\n' "$0" >&2
  exit 1
fi
if ! command -v mkarchiso >/dev/null 2>&1 || [[ ! -d "$profile_source" ]]; then
  printf 'Instale o pacote archiso antes de compilar a ISO.\n' >&2
  exit 1
fi
if [[ ! -f "$appimage" || ! -x "$appimage" ]]; then
  printf 'AppImage do WPS5 não encontrado ou sem permissão de execução: %s\n' "$appimage" >&2
  exit 1
fi

cp -a "$profile_source/." "$profile_dir/"
grep -q '^iso_name=' "$profile_dir/profiledef.sh" || {
  printf 'O perfil releng instalado não contém a configuração iso_name esperada.\n' >&2
  exit 1
}
sed -i 's/^iso_name=.*/iso_name="zps5"/' "$profile_dir/profiledef.sh"
sed -i "s/^iso_label=.*/iso_label=\"ZPS5_$(date +%Y%m)\"/" "$profile_dir/profiledef.sh"
cat "$repo_root/packaging/archiso/packages.extra.x86_64" >> "$profile_dir/packages.x86_64"
cp -a "$repo_root/packaging/archiso/airootfs/." "$profile_dir/airootfs/"

install -d -m 0755 \
  "$profile_dir/airootfs/usr/share/zps5" \
  "$profile_dir/airootfs/usr/share/zps5-installer" \
  "$profile_dir/airootfs/usr/local/bin" \
  "$profile_dir/airootfs/usr/local/lib"
install -m 0755 "$appimage" "$profile_dir/airootfs/usr/share/zps5/WPS5.AppImage"
install -m 0644 "$repo_root/packaging/archiso/installer.py" "$profile_dir/airootfs/usr/share/zps5-installer/installer.py"
install -m 0755 "$repo_root/packaging/archiso/install-helper.py" "$profile_dir/airootfs/usr/local/lib/zps5-install-helper"
install -m 0644 "$repo_root/frontend/assets/icons/logo.png" "$profile_dir/airootfs/usr/share/zps5/logo.png"
install -m 0644 "$repo_root/packaging/arch/wps5-session" "$profile_dir/airootfs/usr/share/zps5/wps5-session"
install -m 0644 "$repo_root/packaging/arch/wps5-session-startup" "$profile_dir/airootfs/usr/share/zps5/wps5-session-startup"
install -m 0644 "$repo_root/packaging/arch/wps5-lock" "$profile_dir/airootfs/usr/share/zps5/wps5-lock"
install -m 0644 "$repo_root/packaging/arch/wps5-wayland.desktop" "$profile_dir/airootfs/usr/share/zps5/wps5-wayland.desktop"
install -m 0644 "$repo_root/packaging/arch/labwc-rc.xml" "$profile_dir/airootfs/usr/share/zps5/labwc-rc.xml"
install -m 0644 "$repo_root/packaging/arch/labwc-autostart" "$profile_dir/airootfs/usr/share/zps5/labwc-autostart"

mkdir -p -- "$output_dir" "$work_dir"
mkarchiso -v -w "$work_dir" -o "$output_dir" "$profile_dir"
printf 'ISO ZPS5 criada em %s\n' "$output_dir"
