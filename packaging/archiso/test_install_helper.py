import importlib.util
import json
import pathlib
import unittest
from unittest import mock


HELPER_PATH = pathlib.Path(__file__).with_name("install-helper.py")
SPEC = importlib.util.spec_from_file_location("zps5_install_helper", HELPER_PATH)
helper = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(helper)


class InstallHelperValidationTests(unittest.TestCase):
    def test_accepts_valid_install_config(self):
        config = {
            "device": "/dev/nvme0n1",
            "username": "player_1",
            "hostname": "zps5-console",
            "timezone": "Etc/UTC",
            "password": "a-secure-password",
        }

        self.assertEqual(helper.validate_config(config), config)

    def test_rejects_partitions_and_invalid_usernames(self):
        config = {
            "device": "/dev/nvme0n1p1",
            "username": "Player One",
            "hostname": "zps5",
            "timezone": "Etc/UTC",
            "password": "a-secure-password",
        }

        with self.assertRaisesRegex(RuntimeError, "disk is invalid"):
            helper.validate_config(config)

        config["device"] = "/dev/nvme0n1"
        with self.assertRaisesRegex(RuntimeError, "username"):
            helper.validate_config(config)

        config["username"] = "root"
        with self.assertRaisesRegex(RuntimeError, "username"):
            helper.validate_config(config)

    def test_rejects_hostnames_that_cannot_be_used_by_linux(self):
        config = {
            "device": "/dev/nvme0n1",
            "username": "player_1",
            "hostname": "zps5-",
            "timezone": "Etc/UTC",
            "password": "a-secure-password",
        }

        with self.assertRaisesRegex(RuntimeError, "computer name"):
            helper.validate_config(config)

    def test_rejects_removable_or_mounted_target_disks(self):
        disk = {
            "name": "sdb",
            "path": "/dev/sdb",
            "type": "disk",
            "size": 64 * 1024**3,
            "tran": "usb",
            "rm": "1",
            "ro": "0",
            "children": [],
        }
        swap_result = mock.Mock(stdout="")
        disk_result = mock.Mock(stdout=json.dumps({"blockdevices": [disk]}))
        with mock.patch.object(
            helper.subprocess,
            "run",
            side_effect=[swap_result, disk_result],
        ):
            with self.assertRaisesRegex(RuntimeError, "removable or USB"):
                helper.get_target_disk("/dev/sdb")

        disk["tran"] = "sata"
        disk["rm"] = "0"
        disk["children"] = [
            {"name": "sdb1", "type": "part", "mountpoints": ["/run/archiso/bootmnt"]}
        ]
        disk_result = mock.Mock(stdout=json.dumps({"blockdevices": [disk]}))
        with mock.patch.object(
            helper.subprocess,
            "run",
            side_effect=[swap_result, disk_result],
        ):
            with self.assertRaisesRegex(RuntimeError, "mounted"):
                helper.get_target_disk("/dev/sdb")

    def test_rejects_target_disks_used_for_swap(self):
        disk = {
            "name": "sda",
            "path": "/dev/sda",
            "type": "disk",
            "size": 64 * 1024**3,
            "tran": "sata",
            "rm": "0",
            "ro": "0",
            "children": [
                {"name": "sda2", "path": "/dev/sda2", "type": "part", "mountpoints": []}
            ],
        }
        swap_result = mock.Mock(stdout="/dev/sda2\n")
        disk_result = mock.Mock(stdout=json.dumps({"blockdevices": [disk]}))
        with mock.patch.object(
            helper.subprocess,
            "run",
            side_effect=[swap_result, disk_result],
        ):
            with self.assertRaisesRegex(RuntimeError, "actively used as swap"):
                helper.get_target_disk("/dev/sda")


if __name__ == "__main__":
    unittest.main()
