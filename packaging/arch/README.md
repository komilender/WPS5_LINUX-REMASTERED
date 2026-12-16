# ZPS5 Console on Arch Linux and CachyOS

ZPS5 is an application and optional console-style desktop session layered on
an existing Arch Linux installation. It is not a Linux distribution or OS
installer and does not format or partition disks.

Download the single `ZPS5-Console-Installer-*.tar.gz` package from the
[project Releases](https://github.com/komilender/WPS5_LINUX-REMASTERED/releases).
Extract it and run `sudo ./install-wps5-console.sh` from the extracted
directory. The script supports Arch Linux and Arch derivatives such as
CachyOS. It upgrades the system with pacman, installs the app/session
dependencies, and configures SDDM automatic login for an existing personal
Linux account. It never creates a new OS account or runs WPS5 as root.

Automatic login reduces physical security: the selected account's files are
available to anyone with access to the computer. Press `Ctrl+Alt+F3` to open a
text terminal. Run `sudo wps5-console-login-mode manual` to restore the normal
login prompt, or `sudo wps5-console-login-mode auto` to enable direct WPS5
startup again. Run `sudo /opt/wps5/uninstall-wps5-console.sh` to remove the
WPS5 session and restore the previously configured display manager. The
uninstaller preserves user data and does not remove installed dependencies.

The WPS5 online account is optional. In console mode, the application
automatically restores the last selected local WPS5 profile.

Quick guides:

- [Português do Brasil](./INSTALL-PT-BR.txt)
- [English](./INSTALL-EN.txt)
- [Italiano](./INSTALL-IT.txt)
