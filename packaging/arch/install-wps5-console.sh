#!/usr/bin/env bash
set -euo pipefail

if (( EUID != 0 )); then
  printf 'Execute o instalador como administrador: sudo %q\n' "$0" >&2
  exit 1
fi

script_dir="$(cd -- "$(dirname -- "$0")" && pwd -P)"
session_dir="$script_dir/session"
appimage="$script_dir/WPS5.AppImage"
state_dir="/var/lib/wps5-console-installer"
login_config="/etc/sddm.conf.d/99-wps5-console.conf"

if [[ ! -r /etc/os-release ]] || ! command -v pacman >/dev/null 2>&1; then
  printf 'Este instalador requer Arch Linux ou uma derivada compatível, como CachyOS.\n' >&2
  exit 1
fi
# shellcheck disable=SC1091
source /etc/os-release
if [[ "${ID:-}" != arch && "${ID:-}" != cachyos && " ${ID_LIKE:-} " != *" arch "* ]]; then
  printf 'Distribuição não compatível: %s. Requer Arch Linux ou uma derivada Arch.\n' "${PRETTY_NAME:-desconhecida}" >&2
  exit 1
fi

if [[ ! -f "$appimage" || ! -d "$session_dir" ]]; then
  printf 'Pacote incompleto. Extraia o arquivo oficial inteiro e execute o instalador dentro da pasta extraída.\n' >&2
  exit 1
fi
if [[ -e "$state_dir" ]]; then
  printf 'Já existe estado de instalação do WPS5 em %s. Verifique a instalação anterior antes de continuar.\n' "$state_dir" >&2
  exit 1
fi

user="${SUDO_USER:-}"
if [[ -z "$user" || "$user" == root ]] || ! getent passwd "$user" >/dev/null 2>&1; then
  if [[ ! -r /dev/tty ]]; then
    printf 'Não foi possível identificar seu usuário Linux. Execute sudo a partir da conta que usará o console.\n' >&2
    exit 1
  fi
  read -r -p 'Usuário Linux que entrará automaticamente no WPS5: ' user </dev/tty
fi
user_record="$(getent passwd "$user" || true)"
if [[ -z "$user_record" ]]; then
  printf 'O usuário Linux “%s” não existe.\n' "$user" >&2
  exit 1
fi
IFS=: read -r _ _ user_id _ _ _ user_shell <<<"$user_record"
if [[ ! "$user" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] \
  || [[ ! "$user_id" =~ ^[0-9]+$ ]] \
  || (( user_id < 1000 )) \
  || [[ "$user_shell" == */nologin || "$user_shell" == */false ]]; then
  printf 'Escolha uma conta pessoal ativa (UID 1000 ou superior), não uma conta de sistema.\n' >&2
  exit 1
fi

printf '%s\n' \
  'O instalador vai preparar o WPS5 como sessão principal do computador.' \
  "Usuário com login automático: $user" \
  'O login automático reduz a proteção física dos seus arquivos.' \
  'Seu desktop e seus arquivos não serão apagados; a volta é explicada no guia incluído.' \
  'O pacman atualizará o sistema e instalará Labwc, SDDM e as dependências do WPS5.'
read -r -p 'Digite WPS5 para continuar: ' confirmation </dev/tty
if [[ "$confirmation" != WPS5 ]]; then
  printf 'Instalação cancelada.\n'
  exit 1
fi

if [[ -e "$login_config" ]]; then
  printf 'Já existe %s; o instalador não vai sobrescrever essa configuração.\n' "$login_config" >&2
  exit 1
fi

previous_display_manager_target=""
if [[ -L /etc/systemd/system/display-manager.service ]]; then
  previous_display_manager_target="$(readlink /etc/systemd/system/display-manager.service)"
elif [[ -e /etc/systemd/system/display-manager.service ]]; then
  printf 'A entrada display-manager.service não é um link simbólico; o instalador não vai alterá-la.\n' >&2
  exit 1
fi
previous_sddm_enabled=false
if systemctl is-enabled --quiet sddm.service 2>/dev/null; then
  previous_sddm_enabled=true
fi

pacman -Syu --needed \
  alsa-utils blueman bluez bluez-utils brightnessctl cups exfatprogs flatpak fuse2 \
  labwc mako mesa network-manager-applet networkmanager nm-connection-editor \
  pipewire pipewire-pulse playerctl polkit polkit-gnome sddm swaylock \
  system-config-printer udisks2 wireplumber wlr-randr xdg-desktop-portal \
  xdg-desktop-portal-wlr xdg-user-dirs xdg-utils xorg-server xorg-xwayland

if [[ -e "$login_config" ]]; then
  printf 'A configuração %s apareceu durante a instalação; nenhum arquivo de sessão será sobrescrito.\n' "$login_config" >&2
  exit 1
fi

install -d -m 0755 \
  /opt/wps5 \
  /usr/bin \
  /usr/lib/wps5 \
  /usr/share/wps5/labwc \
  /usr/share/wayland-sessions \
  /usr/share/applications \
  /usr/share/icons/hicolor/512x512/apps \
  /etc/sddm.conf.d \
  "$state_dir"
install -m 0755 "$appimage" /opt/wps5/WPS5.AppImage
install -m 0755 "$session_dir/wps5-session" /usr/bin/wps5-session
install -m 0755 "$session_dir/wps5-session-startup" /usr/lib/wps5/wps5-session-startup
install -m 0755 "$session_dir/wps5-lock" /usr/bin/wps5-lock
install -m 0644 "$session_dir/labwc-rc.xml" /usr/share/wps5/labwc/rc.xml
install -m 0755 "$session_dir/labwc-autostart" /usr/share/wps5/labwc/autostart
install -m 0644 "$session_dir/wps5-wayland.desktop" /usr/share/wayland-sessions/wps5.desktop
install -m 0644 "$script_dir/logo.png" /usr/share/icons/hicolor/512x512/apps/wps5.png
install -m 0755 "$script_dir/uninstall-wps5-console.sh" /opt/wps5/uninstall-wps5-console.sh
install -m 0755 "$script_dir/wps5-console-login-mode" /usr/local/bin/wps5-console-login-mode

printf '%s\n' "$previous_display_manager_target" >"$state_dir/previous-display-manager.target"
printf '%s\n' "$previous_sddm_enabled" >"$state_dir/previous-sddm-enabled"
systemctl get-default >"$state_dir/previous-default-target"
printf '%s\n' "$user" >"$state_dir/user"
chmod 0600 "$state_dir/user" "$state_dir/previous-display-manager.target" \
  "$state_dir/previous-sddm-enabled" "$state_dir/previous-default-target"
printf 'absent\n' >"$state_dir/previous-sddm-autologin-state"
if [[ -e "$login_config" ]]; then
  install -m 0600 "$login_config" "$state_dir/previous-sddm-autologin"
  printf 'present\n' >"$state_dir/previous-sddm-autologin-state"
fi
chmod 0600 "$state_dir/previous-sddm-autologin-state"

cat >"$login_config" <<EOF
[Autologin]
User=$user
Session=wps5.desktop
Relogin=false
EOF
chmod 0644 "$login_config"

cat > /usr/share/applications/wps5.desktop <<'EOF'
[Desktop Entry]
Name=WPS5
Comment=Console-style WPS5 game library
Exec=/opt/wps5/WPS5.AppImage
Icon=wps5
Terminal=false
Type=Application
Categories=Game;
EOF
chmod 0644 /usr/share/applications/wps5.desktop

install -m 0644 "$script_dir/INSTALL-PT-BR.txt" /opt/wps5/INSTALL-PT-BR.txt
touch "$state_dir/installed"
chmod 0600 "$state_dir/installed"

systemctl enable NetworkManager.service
systemctl enable bluetooth.service
systemctl enable cups.service
systemctl enable sddm.service --force
systemctl set-default graphical.target
systemctl daemon-reload

printf '\nWPS5 Console foi instalado para o usuário %s.\n' "$user"
printf 'Reinicie o computador para iniciar diretamente no WPS5.\n'
printf 'Para voltar ao login normal: Ctrl+Alt+F3, entre no terminal e execute sudo /opt/wps5/uninstall-wps5-console.sh\n'
