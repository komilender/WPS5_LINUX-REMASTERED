#!/usr/bin/env bash
set -euo pipefail

destdir="${DESTDIR:-}"
if (( EUID != 0 )) && [[ -z "$destdir" ]]; then
  printf 'Execute este instalador com privilégios administrativos, por exemplo: sudo %q %q\n' "$0" "${1:-WPS5.AppImage}" >&2
  exit 1
fi

if (( $# != 1 )); then
  printf 'Uso: %s /caminho/para/WPS5.AppImage\n' "$0" >&2
  exit 2
fi

script_dir="$(cd -- "$(dirname -- "$0")" && pwd -P)"
repo_root="$(cd -- "$script_dir/../.." && pwd -P)"
appimage="$(realpath -e -- "$1")"

if [[ ! -f "$appimage" || ! -x "$appimage" ]]; then
  printf 'O arquivo AppImage precisa existir e ter permissão de execução: %s\n' "$appimage" >&2
  exit 1
fi

if [[ -z "$destdir" ]] && ! command -v labwc >/dev/null 2>&1; then
  printf 'Instale o compositor labwc antes de habilitar a sessão WPS5.\n' >&2
  exit 1
fi

for source in \
  "$script_dir/wps5-session" \
  "$script_dir/wps5-session-startup" \
  "$script_dir/wps5-lock" \
  "$script_dir/labwc-autostart" \
  "$script_dir/labwc-rc.xml" \
  "$script_dir/wps5-wayland.desktop" \
  "$repo_root/frontend/assets/icons/logo.png"; do
  if [[ ! -f "$source" ]]; then
    printf 'Arquivo necessário não encontrado: %s\n' "$source" >&2
    exit 1
  fi
done

install -d -m 0755 "$destdir/opt/wps5"
install -m 0755 -- "$appimage" "$destdir/opt/wps5/.WPS5.AppImage.new"
mv -f -- "$destdir/opt/wps5/.WPS5.AppImage.new" "$destdir/opt/wps5/WPS5.AppImage"
install -Dm 0755 "$script_dir/wps5-session" "$destdir/usr/bin/wps5-session"
install -Dm 0755 "$script_dir/wps5-session-startup" "$destdir/usr/lib/wps5/wps5-session-startup"
install -Dm 0755 "$script_dir/wps5-lock" "$destdir/usr/bin/wps5-lock"
install -Dm 0644 "$script_dir/labwc-rc.xml" "$destdir/usr/share/wps5/labwc/rc.xml"
install -Dm 0755 "$script_dir/labwc-autostart" "$destdir/usr/share/wps5/labwc/autostart"
install -Dm 0644 "$script_dir/wps5-wayland.desktop" "$destdir/usr/share/wayland-sessions/wps5.desktop"
install -Dm 0644 "$repo_root/frontend/assets/icons/logo.png" "$destdir/usr/share/icons/hicolor/512x512/apps/wps5.png"

printf 'Sessão WPS5 instalada. Termine a sessão atual e escolha “WPS5” na tela de login.\n'
printf 'A sessão padrão não foi alterada. O AppImage fica em /opt/wps5/WPS5.AppImage.\n'
