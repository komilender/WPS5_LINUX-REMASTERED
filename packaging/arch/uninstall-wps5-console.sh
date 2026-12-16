#!/usr/bin/env bash
set -euo pipefail

if (( EUID != 0 )); then
  printf 'Execute o desinstalador com privilégios administrativos: sudo %q\n' "$0" >&2
  exit 1
fi

state_dir="/var/lib/wps5-console-installer"
login_config="/etc/sddm.conf.d/99-wps5-console.conf"
previous_login_state="$state_dir/previous-sddm-autologin-state"
previous_login_config="$state_dir/previous-sddm-autologin"
previous_display_manager="$state_dir/previous-display-manager.target"
previous_default_target="$state_dir/previous-default-target"
previous_sddm_enabled="$state_dir/previous-sddm-enabled"

if [[ ! -f "$state_dir/installed" ]]; then
  printf 'A instalação do WPS5 Console não foi encontrada.\n' >&2
  exit 1
fi

read -r -p 'Isso removerá o WPS5 e restaurará o login anterior. Digite REMOVE, REMOVER ou RIMUOVI: ' confirmation </dev/tty
if [[ "$confirmation" != REMOVE && "$confirmation" != REMOVER && "$confirmation" != RIMUOVI ]]; then
  printf 'Desinstalação cancelada.\n'
  exit 1
fi

rm -f -- "$login_config"
if [[ -f "$previous_login_state" ]] && [[ "$(<"$previous_login_state")" == present ]]; then
  install -Dm 0644 "$previous_login_config" "$login_config"
fi

systemctl disable sddm.service
if [[ -s "$previous_display_manager" ]]; then
  install -d -m 0755 /etc/systemd/system
  ln -sfn -- "$(<"$previous_display_manager")" /etc/systemd/system/display-manager.service
else
  rm -f -- /etc/systemd/system/display-manager.service
fi
if [[ -f "$previous_sddm_enabled" ]] && [[ "$(<"$previous_sddm_enabled")" == true ]]; then
  systemctl enable sddm.service --force
fi
if [[ -s "$previous_default_target" ]]; then
  systemctl set-default "$(<"$previous_default_target")"
fi
systemctl daemon-reload

rm -f -- \
  /usr/share/applications/wps5.desktop \
  /usr/share/icons/hicolor/512x512/apps/wps5.png \
  /usr/share/wayland-sessions/wps5.desktop \
  /usr/share/wps5/labwc/autostart \
  /usr/share/wps5/labwc/rc.xml \
  /usr/lib/wps5/wps5-session-startup \
  /usr/bin/wps5-lock \
  /usr/bin/wps5-session \
  /usr/local/bin/wps5-console-login-mode \
  /opt/wps5/WPS5.AppImage \
  /opt/wps5/INSTALL-PT-BR.txt \
  /opt/wps5/uninstall-wps5-console.sh
rmdir -- /usr/share/wps5 /usr/lib/wps5 /opt/wps5 2>/dev/null || true
rm -f -- \
  "$state_dir/installed" \
  "$state_dir/user" \
  "$state_dir/previous-display-manager.target" \
  "$state_dir/previous-sddm-enabled" \
  "$state_dir/previous-default-target" \
  "$state_dir/previous-sddm-autologin-state" \
  "$state_dir/previous-sddm-autologin"
rmdir -- "$state_dir" 2>/dev/null || true

printf '\nWPS5 Console foi removido. Jogos, arquivos pessoais e configurações do usuário foram preservados.\n'
printf 'Reinicie o computador para iniciar o desktop anterior.\n'
