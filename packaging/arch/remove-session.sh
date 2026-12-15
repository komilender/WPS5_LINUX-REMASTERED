#!/usr/bin/env bash
set -euo pipefail

destdir="${DESTDIR:-}"
if (( EUID != 0 )) && [[ -z "$destdir" ]]; then
  printf 'Execute este desinstalador com privilégios administrativos, por exemplo: sudo %q\n' "$0" >&2
  exit 1
fi

rm -f -- \
  "$destdir/usr/share/wayland-sessions/wps5.desktop" \
  "$destdir/usr/share/icons/hicolor/512x512/apps/wps5.png" \
  "$destdir/usr/share/wps5/labwc/autostart" \
  "$destdir/usr/share/wps5/labwc/rc.xml" \
  "$destdir/usr/lib/wps5/wps5-session-startup" \
  "$destdir/usr/bin/wps5-session" \
  "$destdir/usr/bin/wps5-lock" \
  "$destdir/opt/wps5/WPS5.AppImage" \
  "$destdir/opt/wps5/.WPS5.AppImage.new"

rmdir -- "$destdir/usr/share/wps5/labwc" "$destdir/usr/share/wps5" "$destdir/usr/lib/wps5" "$destdir/opt/wps5" 2>/dev/null || true
printf 'Sessão WPS5 removida. Os dados pessoais do WPS5 em sua pasta pessoal foram preservados.\n'
