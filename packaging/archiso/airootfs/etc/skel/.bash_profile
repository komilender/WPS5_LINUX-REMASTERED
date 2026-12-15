if [[ "$(tty)" == '/dev/tty1' && -z "${WAYLAND_DISPLAY:-}" ]]; then
  exec dbus-run-session cage -- /usr/bin/python3 /usr/share/zps5-installer/installer.py
fi
