#!/usr/bin/env python3
import json
import os
import pwd
import re
import stat
import subprocess
import sys
import time

MIN_DISK_BYTES = 25 * 1024 ** 3
APPIMAGE_SOURCE = "/usr/share/zps5/WPS5.AppImage"
SESSION_SOURCE = "/usr/share/zps5"
SESSION_FILES = {
    "wps5-session": ("/usr/bin/wps5-session", 0o755),
    "wps5-session-startup": ("/usr/lib/wps5/wps5-session-startup", 0o755),
    "wps5-lock": ("/usr/bin/wps5-lock", 0o755),
    "wps5-wayland.desktop": ("/usr/share/wayland-sessions/wps5.desktop", 0o644),
    "labwc-rc.xml": ("/usr/share/wps5/labwc/rc.xml", 0o644),
    "labwc-autostart": ("/usr/share/wps5/labwc/autostart", 0o755),
}


def emit(message):
    print(message, flush=True)


def run(args, input_text=None, check=True):
    emit("$ " + " ".join(args))
    process = subprocess.Popen(
        args,
        stdin=subprocess.PIPE if input_text is not None else subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    if input_text is not None:
        process.stdin.write(input_text)
        process.stdin.close()
    for line in process.stdout:
        emit(line.rstrip())
    code = process.wait()
    if check and code != 0:
        raise RuntimeError(f"Command failed with exit code {code}: {args[0]}")
    return code


def read_install_config(config_path):
    uid = os.environ.get("PKEXEC_UID")
    if not uid or not uid.isdigit():
        raise RuntimeError("The live installer authorization identity is missing.")
    expected_directory = f"/run/user/{uid}/zps5-installer"
    if os.path.realpath(os.path.dirname(config_path)) != expected_directory:
        raise RuntimeError("The installation configuration is outside the private session directory.")
    descriptor = os.open(config_path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
    try:
        details = os.fstat(descriptor)
        if (
            not stat.S_ISREG(details.st_mode)
            or details.st_uid != int(uid)
            or stat.S_IMODE(details.st_mode) & 0o077
        ):
            raise RuntimeError("The installation configuration has unsafe ownership or permissions.")
        with os.fdopen(descriptor, "r", encoding="utf-8", closefd=False) as config_file:
            config = json.load(config_file)
    finally:
        os.close(descriptor)
        try:
            os.unlink(config_path)
        except FileNotFoundError:
            pass

    if not isinstance(config, dict):
        raise RuntimeError("The installation configuration is invalid.")
    return config


def validate_config(config):
    device = config.get("device")
    username = config.get("username")
    hostname = config.get("hostname")
    timezone = config.get("timezone")
    password = config.get("password")
    if not isinstance(device, str) or not re.fullmatch(
        r"/dev/(?:sd[a-z]+|nvme\d+n\d+|mmcblk\d+|vd[a-z]+)", device
    ):
        raise RuntimeError("The selected installation disk is invalid.")
    if (
        not isinstance(username, str)
        or username in {"root", "nobody"}
        or not re.fullmatch(r"[a-z_][a-z0-9_-]{0,31}", username)
    ):
        raise RuntimeError("Choose a username containing only lowercase letters, digits, _ or -.")
    try:
        existing_user = pwd.getpwnam(username)
    except KeyError:
        existing_user = None
    if existing_user and existing_user.pw_uid < 1000:
        raise RuntimeError("The chosen username is reserved for a system account.")
    if not isinstance(hostname, str) or not re.fullmatch(
        r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?", hostname
    ):
        raise RuntimeError("The computer name is invalid.")
    if not isinstance(timezone, str) or not re.fullmatch(r"[A-Za-z0-9_+-]+(?:/[A-Za-z0-9_+-]+){1,3}", timezone):
        raise RuntimeError("The time zone is invalid.")
    timezone_root = os.path.realpath("/usr/share/zoneinfo")
    timezone_path = os.path.realpath(os.path.join(timezone_root, timezone))
    if not timezone_path.startswith(timezone_root + os.sep) or not os.path.isfile(timezone_path):
        raise RuntimeError("The selected time zone is not available.")
    if not isinstance(password, str) or not 12 <= len(password) <= 128:
        raise RuntimeError("The password must contain 12 to 128 characters.")
    if any(character in password for character in "\r\n:\0"):
        raise RuntimeError("The password contains unsupported characters.")
    return {
        "device": device,
        "username": username,
        "hostname": hostname,
        "timezone": timezone,
        "password": password,
    }


def get_target_disk(device):
    swaps = subprocess.run(
        ["/usr/bin/swapon", "--show=NAME", "--noheadings", "--raw"],
        check=True,
        capture_output=True,
        text=True,
        timeout=10,
    )
    active_swaps = {
        os.path.realpath(line.strip())
        for line in swaps.stdout.splitlines()
        if line.strip().startswith("/dev/")
    }
    result = subprocess.run(
        [
            "/usr/bin/lsblk",
            "--json",
            "--bytes",
            "--tree",
            "--output",
            "NAME,PATH,TYPE,SIZE,TRAN,RM,RO,MOUNTPOINT,MOUNTPOINTS",
            device,
        ],
        check=True,
        capture_output=True,
        text=True,
        timeout=10,
    )
    rows = json.loads(result.stdout).get("blockdevices") or []
    if len(rows) != 1:
        raise RuntimeError("The selected installation disk could not be verified.")
    disk = rows[0]
    if disk.get("type") != "disk" or disk.get("path") != device:
        raise RuntimeError("Select a whole internal disk, not a partition.")
    descendants = []
    pending = list(disk.get("children") or [])
    while pending:
        partition = pending.pop()
        descendants.append(partition)
        pending.extend(partition.get("children") or [])
    mountpoints = []
    for node in [disk, *descendants]:
        mountpoints.extend(node.get("mountpoints") or [])
        if node.get("mountpoint"):
            mountpoints.append(node["mountpoint"])
    paths = {
        os.path.realpath(node["path"])
        for node in [disk, *descendants]
        if node.get("path")
    }
    if str(disk.get("rm")) == "1" or str(disk.get("tran", "")).lower() == "usb":
        raise RuntimeError("The installer refuses to erase a removable or USB drive.")
    if str(disk.get("ro")) == "1" or any(mountpoints) or paths.intersection(active_swaps):
        raise RuntimeError("The selected disk is read-only, mounted, or actively used as swap.")
    if int(disk.get("size") or 0) < MIN_DISK_BYTES:
        raise RuntimeError("The selected disk must be at least 25 GB.")
    return disk


def require_uefi_and_network():
    if not os.path.isdir("/sys/firmware/efi/efivars"):
        raise RuntimeError("Boot this installer in UEFI mode. Legacy BIOS installation is not supported yet.")
    secure_boot_variables = [
        name
        for name in os.listdir("/sys/firmware/efi/efivars")
        if name.startswith("SecureBoot-")
    ]
    for name in secure_boot_variables:
        with open(os.path.join("/sys/firmware/efi/efivars", name), "rb") as variable:
            data = variable.read(5)
        if len(data) == 5 and data[4] == 1:
            raise RuntimeError("Disable Secure Boot in firmware settings before installing ZPS5.")
    run(
        ["/usr/bin/curl", "--fail", "--silent", "--show-error", "--max-time", "12", "--output", "/dev/null", "https://archlinux.org"]
    )


def get_partition_paths(device):
    for _ in range(20):
        result = subprocess.run(
            ["/usr/bin/lsblk", "--json", "--list", "--output", "PATH,TYPE,PARTN", device],
            check=True,
            capture_output=True,
            text=True,
            timeout=10,
        )
        partitions = {}
        for item in json.loads(result.stdout).get("blockdevices") or []:
            if item.get("type") == "part":
                try:
                    partitions[int(item.get("partn"))] = item["path"]
                except (TypeError, ValueError, KeyError):
                    continue
        if 1 in partitions and 2 in partitions:
            return partitions[1], partitions[2]
        time.sleep(0.5)
    raise RuntimeError("The new disk partitions did not appear.")


def write_file(root, relative_path, contents, mode=0o644):
    destination = os.path.join(root, relative_path.lstrip("/"))
    os.makedirs(os.path.dirname(destination), mode=0o755, exist_ok=True)
    with open(destination, "w", encoding="utf-8") as file:
        file.write(contents)
    os.chmod(destination, mode)


def install_desktop(root):
    os.makedirs(os.path.join(root, "opt/wps5"), mode=0o755, exist_ok=True)
    run(["/usr/bin/install", "-m", "0755", APPIMAGE_SOURCE, os.path.join(root, "opt/wps5/WPS5.AppImage")])
    for source_name, (target_path, mode) in SESSION_FILES.items():
        source = os.path.join(SESSION_SOURCE, source_name)
        target = os.path.join(root, target_path.lstrip("/"))
        os.makedirs(os.path.dirname(target), mode=0o755, exist_ok=True)
        run(["/usr/bin/install", "-m", f"{mode:04o}", source, target])
    icon_directory = os.path.join(root, "usr/share/icons/hicolor/512x512/apps")
    os.makedirs(icon_directory, mode=0o755, exist_ok=True)
    run(["/usr/bin/install", "-m", "0644", "/usr/share/zps5/logo.png", os.path.join(icon_directory, "wps5.png")])


def configure_system(root, config, root_partition):
    username = config["username"]
    hostname = config["hostname"]
    timezone = config["timezone"]

    os.makedirs(os.path.join(root, "etc"), mode=0o755, exist_ok=True)
    write_file(root, "/etc/hostname", hostname + "\n")
    write_file(root, "/etc/hosts", f"127.0.0.1 localhost\n::1 localhost\n127.0.1.1 {hostname}.localdomain {hostname}\n")
    write_file(root, "/etc/locale.gen", "en_US.UTF-8 UTF-8\npt_BR.UTF-8 UTF-8\n")
    write_file(root, "/etc/locale.conf", "LANG=pt_BR.UTF-8\n")
    write_file(root, "/etc/vconsole.conf", "KEYMAP=us\n")
    write_file(root, "/etc/sudoers.d/10-wheel", "%wheel ALL=(ALL:ALL) ALL\n", 0o440)
    write_file(root, "/etc/sddm.conf.d/10-zps5.conf", "[Users]\nRememberLastSession=true\n")
    write_file(root, "/boot/loader/loader.conf", "default zps5.conf\ntimeout 3\nconsole-mode max\neditor no\n")
    root_uuid = subprocess.run(
        ["/usr/bin/blkid", "-s", "UUID", "-o", "value", root_partition],
        check=True,
        capture_output=True,
        text=True,
        timeout=10,
    ).stdout.strip()
    if not re.fullmatch(r"[A-Fa-f0-9-]{16,64}", root_uuid):
        raise RuntimeError("Could not read the root partition UUID.")
    write_file(
        root,
        "/boot/loader/entries/zps5.conf",
        "title ZPS5\nlinux /vmlinuz-linux\ninitrd /intel-ucode.img\ninitrd /initramfs-linux.img\n"
        f"options root=UUID={root_uuid} rw\n",
    )

    run(["/usr/bin/arch-chroot", root, "ln", "-sf", f"/usr/share/zoneinfo/{timezone}", "/etc/localtime"])
    run(["/usr/bin/arch-chroot", root, "locale-gen"])
    run(
        [
            "/usr/bin/arch-chroot",
            root,
            "useradd",
            "--create-home",
            "--groups",
            "wheel",
            "--shell",
            "/bin/bash",
            username,
        ]
    )
    run(["/usr/bin/arch-chroot", root, "chpasswd"], input_text=f"{username}:{config['password']}\n")
    run(["/usr/bin/arch-chroot", root, "passwd", "--lock", "root"])
    run(
        [
            "/usr/bin/arch-chroot",
            root,
            "systemctl",
            "enable",
            "NetworkManager.service",
            "bluetooth.service",
            "cups.service",
            "sddm.service",
        ]
    )
    run(["/usr/bin/bootctl", "--esp-path", os.path.join(root, "boot"), "install"])


def install_zps5(config):
    if os.geteuid() != 0:
        raise RuntimeError("The installer helper must run as root.")
    require_uefi_and_network()
    disk = get_target_disk(config["device"])
    emit(f"Validated internal disk {disk['path']} ({int(disk['size']) / 1024**3:.1f} GB).")

    emit("Erasing the selected disk and creating a UEFI partition layout.")
    run(["/usr/bin/sgdisk", "--zap-all", config["device"]])
    run(["/usr/bin/wipefs", "--all", "--force", config["device"]])
    run(["/usr/bin/sgdisk", "--clear", "--new=1:0:+1G", "--typecode=1:ef00", "--change-name=1:ZPS5_EFI", config["device"]])
    run(["/usr/bin/sgdisk", "--new=2:0:0", "--typecode=2:8300", "--change-name=2:ZPS5_ROOT", config["device"]])
    run(["/usr/bin/partprobe", config["device"]])
    run(["/usr/bin/udevadm", "settle"])
    efi_partition, root_partition = get_partition_paths(config["device"])

    emit("Formatting the EFI and system partitions.")
    run(["/usr/bin/mkfs.fat", "-F", "32", "-n", "ZPS5_EFI", efi_partition])
    run(["/usr/bin/mkfs.ext4", "-F", "-L", "ZPS5_ROOT", root_partition])
    os.makedirs("/mnt", mode=0o755, exist_ok=True)
    run(["/usr/bin/mount", root_partition, "/mnt"])
    os.makedirs("/mnt/boot", mode=0o755, exist_ok=True)
    run(["/usr/bin/mount", efi_partition, "/mnt/boot"])

    packages = [
        "base",
        "linux",
        "linux-firmware",
        "intel-ucode",
        "networkmanager",
        "sudo",
        "sddm",
        "xorg-server",
        "labwc",
        "xorg-xwayland",
        "mesa",
        "wlr-randr",
        "swaylock",
        "polkit",
        "polkit-gnome",
        "mako",
        "network-manager-applet",
        "blueman",
        "bluez",
        "bluez-utils",
        "cups",
        "system-config-printer",
        "flatpak",
        "firefox",
        "pipewire",
        "pipewire-pulse",
        "wireplumber",
        "alsa-utils",
        "udisks2",
        "xdg-utils",
        "xdg-user-dirs",
        "gptfdisk",
        "dosfstools",
        "e2fsprogs",
        "exfatprogs",
        "efibootmgr",
        "curl",
        "unzip",
        "p7zip",
    ]
    emit("Installing Arch Linux and the ZPS5 desktop packages.")
    run(["/usr/bin/pacstrap", "-K", "/mnt", *packages])
    fstab = subprocess.run(
        ["/usr/bin/genfstab", "-U", "/mnt"],
        check=True,
        capture_output=True,
        text=True,
        timeout=20,
    ).stdout
    write_file("/mnt", "/etc/fstab", fstab)
    install_desktop("/mnt")
    configure_system("/mnt", config, root_partition)
    emit("ZPS5 installation completed successfully.")


def cleanup_mounts():
    for mount in ("/mnt/boot", "/mnt"):
        if os.path.ismount(mount):
            result = subprocess.run(
                ["/usr/bin/umount", mount],
                check=False,
                capture_output=True,
                text=True,
                timeout=30,
            )
            if result.returncode:
                details = (result.stderr or result.stdout).strip()
                emit(f"WARNING: Could not unmount {mount}: {details or result.returncode}")


def main(argv):
    if len(argv) == 2 and argv[1] == "reboot":
        if os.geteuid() != 0:
            raise RuntimeError("The reboot helper must run as root.")
        run(["/usr/bin/systemctl", "reboot"])
        return 0
    if len(argv) != 3 or argv[1] != "install":
        raise RuntimeError("Usage: zps5-install-helper install CONFIG | reboot")
    config = validate_config(read_install_config(argv[2]))
    try:
        install_zps5(config)
    finally:
        cleanup_mounts()
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv))
    except Exception as error:
        emit(f"ERROR: {error}")
        sys.exit(1)
