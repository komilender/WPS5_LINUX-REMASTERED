#!/usr/bin/env python3
import json
import os
import pwd
import re
import subprocess
import tempfile
import threading

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import GLib, Gtk

HELPER = "/usr/local/lib/zps5-install-helper"
MIN_DISK_BYTES = 25 * 1024 ** 3


def flatten_devices(devices):
    for device in devices or []:
        yield device
        yield from flatten_devices(device.get("children"))


def mountpoints(device):
    values = device.get("mountpoints") or []
    if device.get("mountpoint"):
        values = [*values, device["mountpoint"]]
    return [value for value in values if value]


def is_valid_username(username):
    if username in {"root", "nobody"} or not re.fullmatch(r"[a-z_][a-z0-9_-]{0,31}", username):
        return False
    try:
        return pwd.getpwnam(username).pw_uid >= 1000
    except KeyError:
        return True


def is_valid_hostname(hostname):
    return bool(re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?", hostname))


def list_install_disks():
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
            "NAME,PATH,TYPE,SIZE,MODEL,TRAN,RM,RO,MOUNTPOINT,MOUNTPOINTS",
        ],
        check=True,
        capture_output=True,
        text=True,
        timeout=10,
    )
    devices = json.loads(result.stdout).get("blockdevices")
    if not isinstance(devices, list):
        raise RuntimeError("The kernel returned an invalid disk list.")

    candidates = []
    for disk in devices:
        if disk.get("type") != "disk":
            continue
        path = disk.get("path", "")
        if not re.fullmatch(r"/dev/(?:sd[a-z]+|nvme\d+n\d+|mmcblk\d+|vd[a-z]+)", path):
            continue
        children = list(flatten_devices(disk.get("children")))
        points = mountpoints(disk) + [point for part in children for point in mountpoints(part)]
        paths = {os.path.realpath(node["path"]) for node in [disk, *children] if node.get("path")}
        if (
            str(disk.get("rm")) == "1"
            or str(disk.get("tran", "")).lower() == "usb"
            or str(disk.get("ro")) == "1"
            or points
            or paths.intersection(active_swaps)
            or int(disk.get("size") or 0) < MIN_DISK_BYTES
        ):
            continue
        model = str(disk.get("model") or "Internal drive").strip()
        candidates.append(
            {
                "path": path,
                "model": model,
                "size": int(disk.get("size") or 0),
            }
        )
    return candidates


class InstallerWindow(Gtk.ApplicationWindow):
    def __init__(self, application):
        super().__init__(application=application, title="ZPS5 · Installation")
        self.set_default_size(1100, 760)
        self.set_position(Gtk.WindowPosition.CENTER)
        self.devices = {}
        self.process = None
        self.config_path = None
        self.complete = False
        self.connect("delete-event", self.prevent_close_during_install)

        provider = Gtk.CssProvider()
        provider.load_from_data(
            b"""
            window { background: #070d17; color: #f3f7fb; }
            .hero { background: linear-gradient(140deg, #10243b, #07111f); border-radius: 20px; padding: 28px; }
            .heading { color: #ffffff; font-size: 30px; font-weight: 700; }
            .subheading { color: #c4d2e0; font-size: 14px; }
            .section { color: #7de8ff; font-size: 16px; font-weight: 700; margin-top: 16px; }
            entry, combobox, button { min-height: 42px; }
            entry { color: #ffffff; background: #101b2a; border: 1px solid #35485e; border-radius: 9px; padding: 8px 11px; }
            button { color: #06121d; background: #7de8ff; border: 0; border-radius: 10px; padding: 8px 18px; font-weight: 700; }
            button.secondary { color: #e6f4ff; background: #1d3046; border: 1px solid #35485e; }
            button:disabled { background: #3b4a58; color: #a0adba; }
            label { color: #d7e2ec; }
            progressbar trough { background: #1b2b3c; border-radius: 6px; min-height: 10px; }
            progressbar progress { background: #2ec7f1; border-radius: 6px; }
            """
        )
        Gtk.StyleContext.add_provider_for_screen(
            self.get_screen(), provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
        )

        outer = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=18)
        outer.set_border_width(28)
        self.add(outer)

        hero = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10)
        hero.get_style_context().add_class("hero")
        hero.pack_start(self.label("ZPS5", "heading"), False, False, 0)
        hero.pack_start(
            self.label(
                "Instale a interface de console ZPS5 sobre o Arch Linux.",
                "subheading",
            ),
            False,
            False,
            0,
        )
        outer.pack_start(hero, False, False, 0)

        self.form = Gtk.Grid(column_spacing=16, row_spacing=12)
        outer.pack_start(self.form, False, False, 0)
        self.add_section("Disco de instalação", 0)
        self.disk_combo = Gtk.ComboBoxText()
        self.disk_combo.set_hexpand(True)
        self.form.attach(self.disk_combo, 1, 0, 2, 1)
        self.refresh_button = Gtk.Button(label="Atualizar")
        self.refresh_button.get_style_context().add_class("secondary")
        self.refresh_button.connect("clicked", lambda *_: self.refresh_disks())
        self.form.attach(self.refresh_button, 3, 0, 1, 1)

        self.add_section("Conta e sistema", 1)
        self.username = self.add_entry("Usuário", "wps5", 1, 1)
        self.hostname = self.add_entry("Nome do computador", "zps5", 2, 1)
        self.timezone = self.add_entry("Fuso horário", "America/Sao_Paulo", 3, 1)
        self.password = self.add_entry("Senha (mínimo 12 caracteres)", "", 4, 1, secret=True)
        self.password_confirmation = self.add_entry("Confirmar senha", "", 5, 1, secret=True)

        self.network_button = Gtk.Button(label="Configurar Wi-Fi")
        self.network_button.get_style_context().add_class("secondary")
        self.network_button.connect("clicked", self.open_network_settings)
        outer.pack_start(self.network_button, False, False, 0)

        warning = Gtk.Label(
            label=(
                "A instalação usará o disco inteiro selecionado e apagará seus dados. "
                "A primeira versão exige inicialização UEFI, Secure Boot desativado e conexão com a internet."
            )
        )
        warning.set_line_wrap(True)
        warning.set_xalign(0)
        warning.set_margin_top(4)
        outer.pack_start(warning, False, False, 0)

        self.confirm_label = Gtk.Label(label="Digite o caminho do disco para confirmar o apagamento:")
        self.confirm_label.set_xalign(0)
        outer.pack_start(self.confirm_label, False, False, 0)
        self.confirm_entry = Gtk.Entry()
        self.confirm_entry.set_placeholder_text("/dev/nvme0n1")
        outer.pack_start(self.confirm_entry, False, False, 0)

        self.progress = Gtk.ProgressBar()
        self.progress.set_show_text(True)
        outer.pack_start(self.progress, False, False, 0)
        self.status_label = Gtk.Label(label="Escolha o disco, crie a conta e confirme a instalação.")
        self.status_label.set_xalign(0)
        self.status_label.set_line_wrap(True)
        outer.pack_start(self.status_label, False, False, 0)

        self.log_view = Gtk.TextView()
        self.log_view.set_editable(False)
        self.log_view.set_cursor_visible(False)
        self.log_view.set_wrap_mode(Gtk.WrapMode.WORD_CHAR)
        self.log_view.set_monospace(True)
        self.log_view.get_buffer().set_text("")
        log_scroll = Gtk.ScrolledWindow()
        log_scroll.set_min_content_height(110)
        log_scroll.set_vexpand(True)
        log_scroll.add(self.log_view)
        outer.pack_start(log_scroll, True, True, 0)

        buttons = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12)
        buttons.set_halign(Gtk.Align.END)
        outer.pack_start(buttons, False, False, 0)
        self.install_button = Gtk.Button(label="Apagar disco e instalar ZPS5")
        self.install_button.connect("clicked", self.start_install)
        buttons.pack_start(self.install_button, False, False, 0)
        self.reboot_button = Gtk.Button(label="Remova o USB e pressione Enter para reiniciar")
        self.reboot_button.set_no_show_all(True)
        self.reboot_button.hide()
        self.reboot_button.connect("clicked", self.reboot)
        buttons.pack_start(self.reboot_button, False, False, 0)

        for field in (
            self.disk_combo,
            self.username,
            self.hostname,
            self.timezone,
            self.password,
            self.password_confirmation,
            self.confirm_entry,
        ):
            field.connect("changed", lambda *_: self.update_install_enabled())
        self.refresh_disks()

    @staticmethod
    def label(text, style):
        label = Gtk.Label(label=text)
        label.set_xalign(0)
        label.get_style_context().add_class(style)
        return label

    def add_section(self, text, row):
        label = self.label(text, "section")
        self.form.attach(label, 0, row, 1, 1)

    def add_entry(self, label_text, placeholder, row, column, secret=False):
        label = Gtk.Label(label=label_text)
        label.set_xalign(0)
        entry = Gtk.Entry()
        entry.set_placeholder_text(placeholder)
        entry.set_hexpand(True)
        if secret:
            entry.set_visibility(False)
        self.form.attach(label, column, row, 1, 1)
        self.form.attach(entry, column + 1, row, 1, 1)
        return entry

    def refresh_disks(self):
        self.disk_combo.remove_all()
        self.devices = {}
        try:
            devices = list_install_disks()
            for device in devices:
                self.devices[device["path"]] = device
                label = f'{device["path"]} · {device["model"]} · {device["size"] / 1024**3:.1f} GB'
                self.disk_combo.append(device["path"], label)
            if devices:
                self.disk_combo.set_active(0)
                self.status_label.set_text(
                    "Discos internos detectados. Confira cuidadosamente o dispositivo antes de continuar."
                )
            else:
                self.status_label.set_text(
                    "Nenhum disco interno desmontado com pelo menos 25 GB foi encontrado."
                )
        except Exception as error:
            self.status_label.set_text(f"Não foi possível consultar os discos: {error}")
        self.update_install_enabled()

    def selected_device(self):
        return self.disk_combo.get_active_id() or ""

    def update_install_enabled(self):
        device = self.selected_device()
        self.install_button.set_sensitive(
            not self.process
            and bool(device)
            and self.confirm_entry.get_text().strip() == device
            and is_valid_username(self.username.get_text().strip())
            and is_valid_hostname(self.hostname.get_text().strip())
            and bool(re.fullmatch(r"[A-Za-z0-9_+-]+(?:/[A-Za-z0-9_+-]+){1,3}", self.timezone.get_text().strip()))
            and os.path.isfile(
                os.path.join("/usr/share/zoneinfo", self.timezone.get_text().strip())
            )
            and len(self.password.get_text()) >= 12
            and self.password.get_text() == self.password_confirmation.get_text()
        )

    def prevent_close_during_install(self, *_):
        if self.process:
            self.status_label.set_text(
                "A instalação está em andamento. Aguarde o resultado antes de fechar esta janela."
            )
            return True
        return False

    def open_network_settings(self, *_):
        try:
            subprocess.Popen(["/usr/bin/nm-connection-editor"])
            self.status_label.set_text("Configure a rede e volte aqui para instalar.")
        except OSError as error:
            self.status_label.set_text(f"Não foi possível abrir as configurações de rede: {error}")

    def append_output(self, line):
        buffer = self.log_view.get_buffer()
        end = buffer.get_end_iter()
        buffer.insert(end, line)
        self.progress.pulse()
        self.progress.set_text("Instalação em andamento")
        self.status_label.set_text(line.strip() or "Instalando ZPS5…")
        return False

    def install_finished(self, exit_code):
        self.process = None
        self.refresh_button.set_sensitive(True)
        self.network_button.set_sensitive(True)
        self.disk_combo.set_sensitive(True)
        for field in (
            self.username,
            self.hostname,
            self.timezone,
            self.password,
            self.password_confirmation,
            self.confirm_entry,
        ):
            field.set_sensitive(True)
        if self.config_path:
            try:
                os.unlink(self.config_path)
            except FileNotFoundError:
                pass
            self.config_path = None
        if exit_code == 0:
            self.complete = True
            self.progress.set_fraction(1.0)
            self.progress.set_text("Instalação concluída")
            self.status_label.set_text(
                "ZPS5 foi instalado. Remova o pendrive e pressione Enter para reiniciar."
            )
            self.install_button.hide()
            self.reboot_button.show()
            self.reboot_button.grab_focus()
        else:
            self.progress.set_text("A instalação falhou")
            self.status_label.set_text(
                f"A instalação terminou com código {exit_code}. Leia os detalhes e corrija a causa antes de tentar novamente."
            )
            self.install_button.set_label("Tentar instalar novamente")
            self.update_install_enabled()
        return False

    def start_install(self, *_):
        device = self.selected_device()
        if device not in self.devices or self.confirm_entry.get_text().strip() != device:
            self.status_label.set_text("Digite exatamente o caminho do disco escolhido.")
            return
        if (
            not is_valid_username(self.username.get_text().strip())
            or not is_valid_hostname(self.hostname.get_text().strip())
            or not re.fullmatch(r"[A-Za-z0-9_+-]+(?:/[A-Za-z0-9_+-]+){1,3}", self.timezone.get_text().strip())
            or not os.path.isfile(
                os.path.join("/usr/share/zoneinfo", self.timezone.get_text().strip())
            )
        ):
            self.status_label.set_text("Confira o usuário, o nome do computador e o fuso horário.")
            return
        if len(self.password.get_text()) < 12 or self.password.get_text() != self.password_confirmation.get_text():
            self.status_label.set_text("Use uma senha de pelo menos 12 caracteres e confirme-a corretamente.")
            return

        config = {
            "device": device,
            "username": self.username.get_text().strip(),
            "hostname": self.hostname.get_text().strip(),
            "timezone": self.timezone.get_text().strip(),
            "password": self.password.get_text(),
        }
        runtime_dir = os.environ.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")
        config_dir = os.path.join(runtime_dir, "zps5-installer")
        os.makedirs(config_dir, mode=0o700, exist_ok=True)
        descriptor, self.config_path = tempfile.mkstemp(prefix="install-", suffix=".json", dir=config_dir)
        os.fchmod(descriptor, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8") as config_file:
            json.dump(config, config_file)
        del config["password"]
        self.password.set_text("")
        self.password_confirmation.set_text("")
        self.install_button.set_sensitive(False)
        self.refresh_button.set_sensitive(False)
        self.network_button.set_sensitive(False)
        self.disk_combo.set_sensitive(False)
        for field in (
            self.username,
            self.hostname,
            self.timezone,
            self.password,
            self.password_confirmation,
            self.confirm_entry,
        ):
            field.set_sensitive(False)
        self.progress.set_fraction(0)
        self.progress.set_text("Aguardando autorização")

        try:
            self.process = subprocess.Popen(
                ["/usr/bin/pkexec", HELPER, "install", self.config_path],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
            )
        except OSError as error:
            self.process = None
            self.status_label.set_text(f"Não foi possível iniciar o instalador: {error}")
            self.install_finished(1)
            return

        def watch_process():
            for line in self.process.stdout:
                GLib.idle_add(self.append_output, line)
            code = self.process.wait()
            GLib.idle_add(self.install_finished, code)

        threading.Thread(target=watch_process, daemon=True).start()

    def reboot(self, *_):
        try:
            subprocess.Popen(["/usr/bin/pkexec", HELPER, "reboot"])
            self.status_label.set_text("Reiniciando…")
            self.reboot_button.set_sensitive(False)
        except OSError as error:
            self.status_label.set_text(f"Não foi possível reiniciar: {error}")


class InstallerApplication(Gtk.Application):
    def __init__(self):
        super().__init__(application_id="org.zps5.installer")

    def do_activate(self):
        window = InstallerWindow(self)
        window.show_all()


if __name__ == "__main__":
    InstallerApplication().run(None)
