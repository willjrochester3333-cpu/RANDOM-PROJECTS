"""hardware drivers on fake buses"""
import pytest

from pipmini.hw.imu import MPU6050


class FakeBus:
    def __init__(self, present):
        self.present, self.writes = present, []

    def write_byte_data(self, addr, reg, val):
        if addr not in self.present:
            raise OSError(121, "Remote I/O error")
        self.writes.append((addr, reg, val))


def test_imu_found_at_its_second_address():
    bus = FakeBus({0x69})
    chip = MPU6050(smbus=bus)
    assert chip.addr == 0x69 and all(a == 0x69 for a, _, _ in bus.writes)


def test_missing_imu_says_what_to_check():
    with pytest.raises(OSError, match="0x68 or 0x69.*i2cdetect"):
        MPU6050(smbus=FakeBus(set()))
