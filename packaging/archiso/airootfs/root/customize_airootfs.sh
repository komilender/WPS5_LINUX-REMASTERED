#!/usr/bin/env bash
set -euo pipefail

useradd --create-home --groups wheel,audio,video,storage,power --shell /bin/bash zps5live
passwd --delete zps5live
passwd --lock root

install -d -m 0755 /etc/systemd/system/getty@tty1.service.d
systemctl enable NetworkManager.service
systemctl enable systemd-timesyncd.service
systemctl enable getty@tty1.service
