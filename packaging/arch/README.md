# WPS5 Arch Wayland session (preview)

This adds WPS5 as an optional Wayland session in the display manager. It does
not replace or remove GNOME, KDE, XFCE, or the current login session. To return
to the existing desktop, log out and select it again on the login screen.

## Requirements

On Arch Linux, install the compositor and AppImage runtime:

```bash
sudo pacman -S --needed labwc wlr-randr swaylock fuse2
```

For authorization prompts, notifications, and the Wi-Fi, Bluetooth, and
printer setup buttons in WPS5, install the corresponding desktop tools:

```bash
sudo pacman -S --needed polkit-gnome mako network-manager-applet blueman system-config-printer
```

`xorg-xwayland` may be needed by legacy desktop applications. NetworkManager
must be installed and running for WPS5's network controls.

Quick installation guides:

- [Português do Brasil](./INSTALL-PT-BR.txt)
- [English](./INSTALL-EN.txt)
- [Italiano](./INSTALL-IT.txt)

## Install

Download the WPS5 AppImage and the matching `WPS5-Arch-Session-*.tar.gz` asset
from the same GitHub prerelease. Extract the session archive, make the AppImage
executable, then run the installer as root:

```bash
chmod +x WPS5-*-x86_64.AppImage
sudo ./packaging/arch/install-session.sh ./WPS5-*-x86_64.AppImage
```

The installer copies the AppImage to `/opt/wps5`, installs a Labwc session
entry, and adds a small Labwc config. It does not change the default session,
install packages, or alter user files. WPS5 itself must always run as the
logged-in user, never as root. The session launches the AppImage in
extract-and-run mode to avoid FUSE mount problems on some systems.

Log out and select **WPS5** from the display manager's session menu. `Alt+Tab`
uses Labwc's window switcher for external applications. `Super+L` locks the
session with `swaylock`; `Ctrl+Alt+Backspace` exits the WPS5 session and returns
to the display manager. If WPS5 closes, Labwc exits too, leaving the normal
login screen available for recovery.

## Remove

Run the matching `remove-session.sh` as root. It removes only the installed
WPS5 session files and AppImage; it preserves WPS5 settings and user data.
