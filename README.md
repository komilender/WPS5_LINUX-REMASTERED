
# WPS5

## Linux (Arch Linux)

The Linux build is distributed as an x86_64 AppImage. On Arch Linux, install
FUSE 2 support first (`fuse2`), download `WPS5-<version>-x86_64.AppImage` from
the project's Releases page, then run:

```bash
chmod +x WPS5-<version>-x86_64.AppImage
./WPS5-<version>-x86_64.AppImage
```

The `1.1.8-beta.2` prerelease includes the WPS5 App Store and an optional
Wayland login session using
Labwc. It keeps the existing desktop session untouched: install the matching
`WPS5-Arch-Session-*.tar.gz` asset and AppImage by following
[the Arch session guide](./packaging/arch/README.md), then choose **WPS5** from
the display manager. WPS5 does not become the default session automatically.
Use `Alt+Tab` to switch to external app windows, `Super+L` to lock, and
`Ctrl+Alt+Backspace` to exit back to the login screen. This is a hardware
preview; keep your current desktop session available for recovery.

The Settings → App Store screen can search/install/remove user-scoped Flatpak
apps and search Steam games. Flatpak apps are installed from Flathub without
administrator access. If Flatpak is missing, WPS5 can request its installation
through the Arch package manager; on other distributions install Flatpak using
their package manager first. Steam purchases and downloads are completed in
the official Steam client: sign in there with your password or QR code and
approve Steam Guard there. WPS5 never asks for or stores Steam credentials.

To build it from this repository, install the frontend and backend npm
dependencies, then run `npm run electron:build:linux` from `frontend/`.
The build is intended for native Linux x86_64 systems. Steam discovery checks
standard, XDG data, and Flatpak Steam library locations. Installed desktop
applications and native Linux emulators can be detected; Windows `.exe` files
can be launched through Wine when it is installed. `playerctl` enables MPRIS
media controls (`sudo pacman -S playerctl`).

## ZPS5 Arch OS installer (experimental)

The repository includes a live ISO profile and a graphical installer for a
fresh Arch Linux installation. The installer uses the entire selected disk;
all existing data on that disk will be erased. It currently requires an x86_64
Arch Linux build machine, UEFI boot, Secure Boot disabled, and an internet
connection. The target disk must be an unmounted internal disk of at least
25 GiB and must not be in use as swap.

Build a current AppImage from `frontend/`:

```bash
npm install
npm run electron:build:linux
```

Then, from the repository root on Arch Linux, install `archiso` and build the
ISO using the generated AppImage:

```bash
sudo pacman -Syu
sudo pacman -S --needed archiso
sudo ./packaging/archiso/build-zps5-iso.sh frontend/dist-electron/WPS5-<version>-x86_64.AppImage
```

The ISO is written to `frontend/dist-electron/`. Before installing on a
physical computer, boot the ISO in a virtual machine and use a disposable
virtual disk. The WPS5 USB creator can then prepare a Ventoy USB and copy the
ISO; preparing the USB erases its existing contents. No prebuilt ISO is
included in the source branch. A GitHub Actions workflow builds the ISO and
publishes it as a prerelease asset when this installer branch or `main` is
updated; wait for that workflow to finish successfully before looking for the
download in GitHub Releases.

Xbox Game Pass/Microsoft Store integration and the XInput gamepad overlay
listener remain Windows-only.

The Arch Linux system panel is available at Settings → System → Arch Linux.
It reports the current distribution/session and can create a non-destructive
`~/Games/WPS5` directory tree for PC games, emulator libraries, and captures.
The package manager searches Arch's official repositories and can install,
remove, or upgrade packages. Each administrative transaction requires an
in-app confirmation followed by Polkit authorization; WPS5 never runs as root.
Installations run a full system synchronization/upgrade (`pacman -Syu`) to
avoid unsupported partial upgrades. Configure a Polkit authentication agent
in the desktop session for authorization prompts to appear. This first system
control phase does not manage AUR packages or provide arbitrary root commands.

The Arch controls screen also supports saved NetworkManager profiles, launching
NetworkManager's Wi-Fi/VPN editor, PipeWire or PulseAudio volume/mute,
`xrandr` resolutions under X11 and `wlr-randr` modes under Wayland with a
15-second revert prompt, `brightnessctl`, Bluetooth power and previously paired
devices plus optional Blueman pairing, and confirmed
suspend/reboot/shutdown actions. Storage reporting is read-only except for
mounting or unmounting writable removable partitions; system partitions are
protected, and formatting or partition-table editing is intentionally not
offered. User accounts can be created or removed (home directories are kept
when removing an account), and membership in `wheel` can be managed explicitly.
Optional `system-config-printer` integration opens printer setup. The firewall
screen only toggles an existing `firewalld` or `ufw` installation;
it does not author firewall rules. Each administrative change has a WPS5
confirmation and uses Polkit. Hardware controls depend on the corresponding
Arch utilities and active desktop services. Direct network controls use saved
profiles; new Wi-Fi/VPN setup is delegated to NetworkManager's editor, and
Bluetooth pairing opens Blueman. WPS5 does not collect or store those
credentials. Start WPS5 as a normal user, never with `sudo`.
The systemd panel lists installed services and can start, stop, enable, or
disable nonessential units; critical session, networking, Polkit, and systemd
services are protected from stopping or disabling.

Settings → Emulation supports automatic installation of PCSX2 (PS2), RPCS3
(PS3), PPSSPP (PSP), and Xenia Canary (Xbox 360) on Linux x86_64. AppImages are
stored under `~/Games/WPS5/Emuladores/.wps5-apps`; put your legally obtained
games in their matching console folders under `~/Games/WPS5/Emuladores`.
WPS5 checks those folders in the background and adds newly found games to its
library. PS2 BIOS files and PS3 firmware are not bundled or downloaded; supply
your own PS2 BIOS and install official PS3 firmware through RPCS3. RPCS3's
official download endpoint may be unavailable in some regions or networks; if
the automatic download fails, use the official RPCS3 site from the emulator
setup screen.

The Settings menu also includes a basic web browser and file manager. The
integrated browser uses Electron's Chromium webview (it does not embed Firefox)
with a console-inspired interface and an isolated persistent profile. Links
that request a new window open in the current browser view; non-web protocols
and site permission requests are denied. The file manager
starts in the current user's home directory, hides symbolic links, and limits
navigation and file operations to that directory; deletion uses the system
Trash rather than permanent removal.


<img width="1919" height="825" alt="Captura de pantalla 2026-10-30 214235" src="https://github.com/user-attachments/assets/855aead0-3cc6-47e7-887b-e04acf43e067" />


# v1.1.6 AVAILABLE NOW!

# Custom your Home

<img width="1918" height="826" alt="Captura de pantalla 2026-09-06 234427" src="https://github.com/user-attachments/assets/7c8b0e29-6dfa-4f0f-8ba4-cae08399e01e" />

# Customize your Widgets

<img width="1917" height="823" alt="image" src="https://github.com/user-attachments/assets/93f42040-98d1-44b9-bb41-9720a055f402" />

# Game preview
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/e35b75c0-7d32-4cb0-90ee-140c884651b3" />


# Profile
<img width="1918" height="1078" alt="image" src="https://github.com/user-attachments/assets/d04ed85a-2b9f-45d6-8a18-1f7c465d04e9" />

# Media
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/260e444a-b3bf-44b4-823c-70502bb4ab59" />


# Floating Menu

<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/756f059b-2fad-41ff-abd8-9dd283f2bc15" />


# Wallpaper selector

<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/dda444eb-04bb-46d9-b305-54c2b009a234" />


# Search

<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/5d33e1eb-e769-426b-bdd6-3a30bf54aeda" />







# Library & Steam

<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/d816f2cf-7fb8-49d8-aa92-905d06a9840c" />


<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/297a4c7f-44fb-4914-9990-71698d8ab72e" />





# RELEASES
In the “Release” section, you'll find the portable version and the installer for the program.


# Guide to Adding Local Games

- Go to the Home tab
- In the widget panel, click the “Add Game” widget
- A modal will open showing all installed programs
  <img width="1912" height="1079" alt="image" src="https://github.com/user-attachments/assets/25a0bf63-26f4-4f2f-a948-e515e30a8c6a" />
- Select your games
- Check the “Games” category (it's already checked by default)
- Select the platform (PC is selected by default)
- If the game you want to add isn’t listed in the modal, click “Browse”
- A file explorer window will open; add your .exe files
- Once you’ve selected your games, add them, and they’ll appear in your library under “Installed”
 <img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/e83b5af8-4b75-4087-a6dd-3d6881973cc4" />
- Once added, if you notice that their metadata hasn’t downloaded, correct the game title and click “Sync”
  <img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/195d5d08-6fb0-4493-abc5-e422b64b3e99" />

<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/77e25c83-a335-485a-8b2f-c2533a5c86d8" />

# To add your emulator games

- Open your emulator and create shortcuts for your games
- I recommend creating a folder and adding your shortcuts there instead of leaving them on the desktop
- Then add them using the “Add Games” widget modal
- Select your platform and add them
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/2b2f740e-8d58-42b0-a175-5cb045d057d8" />
<img width="1328" height="734" alt="image" src="https://github.com/user-attachments/assets/98c8b192-0fbf-41b0-acdd-bb6787af6e36" />
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/aed0159c-c994-4382-856c-90c173a61e15" />

# Guide to Editing Your Profile

- Tap your username; a floating menu will appear at the bottom
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/dd8b553d-b1ae-4c77-8a77-a4b45587ef59" />

- Go to profile
- edit profile
- profile picture
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/7ac4ea0d-02e8-4408-a0d1-8f200a7616fd" />
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/21a85941-47ad-4ca2-ae25-247fa8f5ec14" />
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/69106389-4a6d-4ad8-b6b0-c7b54237ee57" />
This applies if you haven't set up your profile photo (avatar) folder.

# Basic Guide to the First Things You Should Set Up
- Go to Settings -> Accessibility
- Select your dedicated wallpaper folder
- Select your screenshot folder; you can use the same one that Xbox uses, like I do
- If you use the RPCS3 emulator, enter the location of your EXE file—this is for achievements
- select your avatar dedicated folder
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/a035a2c9-a302-47e4-9cc6-bfccc7949ab4" />
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/53952b78-cbfd-426a-9983-74589ee62e38" />
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/0e598fe2-50c8-46f0-ad43-20984f815a17" />

# Sign in to Steam
- Go to Settings -> Accessibility -> Steam
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/6f48086d-635d-4c61-b4fb-ae8b3ec60494" />


## License and Legal Notice

### Code License
This project is free software and is distributed under the **GNU AGPL-3.0** license. See the [LICENSE.md](LICENSE.md) file for more details on the terms of use, modification, and distribution.
If you use, fork, or modify this code in your own project, please provide proper attribution and credit to **angelvc25** with a link back to this original repository.

### Disclaimer
* **Independent Project:** **WPS5 Launcher** is an independent, non-profit project developed by fans. It is not affiliated with, associated with, authorized by, endorsed by, or officially connected in any way to Sony Interactive Entertainment Inc. or any of its subsidiaries or affiliates.
* **Trademarks:** “PlayStation,” “PS5,” and associated logos or visual elements are trademarks or registered trademarks of Sony Interactive Entertainment Inc. They are used solely for descriptive and illustrative purposes.
* **User Content:** This software is solely a user interface (frontend). It does not include, distribute, or promote the illegal downloading of games, BIOS files, or copyrighted material. The user is solely responsible for using their own legal copies.








