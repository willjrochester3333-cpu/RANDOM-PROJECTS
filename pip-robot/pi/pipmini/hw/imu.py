"""
imu.py - the MPU-6050 (I2C 0x68, on the chest floor) and a filter that knows which way is down.

The walking models need two things from it, in the robot's body axes (x = PIP's left,
y = PIP's back, z = up): the direction of gravity and the turn rates.  A complementary filter
trusts the gyro over short times and the accelerometer over long ones.

The chip can be mounted any way round: `python3 -m pipmini.tools.calibrate imu` asks you to
stand PIP up and lay it on its back, and works out the axis map and the gyro offsets.
"""
import math
import time

import numpy as np

from .. import config as C

PWR_MGMT_1, SMPLRT_DIV, CONFIG, GYRO_CONFIG, ACCEL_CONFIG, ACCEL_XOUT_H = 0x6B, 0x19, 0x1A, 0x1B, 0x1C, 0x3B
ACC_LSB = 8192.0           # +-4 g
GYRO_LSB = 65.5            # +-500 deg/s


def _s16(hi, lo):
    v = (hi << 8) | lo
    return v - 65536 if v & 0x8000 else v


class MPU6050:
    def __init__(self, bus=C.I2C_BUS, addr=C.MPU6050_ADDR, smbus=None):
        if smbus is None:
            from smbus2 import SMBus
            smbus = SMBus(bus)
        self.bus = smbus
        # 0x68 normally; 0x69 on boards with the AD0 pin pulled high
        tries = [addr] + ([0x69] if addr == 0x68 else [])
        for a in tries:
            try:
                self.bus.write_byte_data(a, PWR_MGMT_1, 0x01)   # wake, PLL on the gyro clock
                break
            except OSError:
                if a == tries[-1]:
                    raise OSError(f"no answer at I2C address {' or '.join(hex(t) for t in tries)} on bus {bus}: "
                                  f"check its VCC, GND, SDA and SCL wires (sudo i2cdetect -y {bus} should "
                                  f"list 68)") from None
        self.addr = addr = a
        self.bus.write_byte_data(addr, SMPLRT_DIV, 4)        # 1 kHz / 5 = 200 Hz
        self.bus.write_byte_data(addr, CONFIG, 0x03)         # 44 Hz low-pass
        self.bus.write_byte_data(addr, GYRO_CONFIG, 0x08)    # +-500 deg/s
        self.bus.write_byte_data(addr, ACCEL_CONFIG, 0x08)   # +-4 g

    def read(self):
        """(accel in g, gyro in rad/s), each a 3-vector in the chip's own axes"""
        b = self.bus.read_i2c_block_data(self.addr, ACCEL_XOUT_H, 14)
        acc = np.array([_s16(b[0], b[1]), _s16(b[2], b[3]), _s16(b[4], b[5])]) / ACC_LSB
        gyr = np.radians(np.array([_s16(b[8], b[9]), _s16(b[10], b[11]), _s16(b[12], b[13])]) / GYRO_LSB)
        return acc, gyr


class Attitude:
    """complementary filter: gravity direction (body axes, about (0,0,-1) upright) and rates"""

    def __init__(self, chip=None, axis_map=None, gyro_bias=None, k=0.02):
        self.chip = chip if chip is not None else MPU6050()
        cal = C.load_calibration()
        # rows: body axis = sum of chip axes; default: chip x -> PIP's left, chip y -> back, z up
        self.M = np.array(axis_map if axis_map is not None else cal.get("imu_axes", np.eye(3).tolist()), float)
        self.bias = np.array(gyro_bias if gyro_bias is not None else cal.get("gyro_bias", [0, 0, 0]), float)
        self.k = k
        self.g = np.array([0.0, 0.0, -1.0])
        self.gyro = np.zeros(3)
        self.acc = np.array([0.0, 0.0, 1.0])
        self.t = None

    def update(self):
        acc, gyr = self.chip.read()
        acc, gyr = self.M @ acc, self.M @ gyr - self.bias
        now = time.monotonic()
        dt = 0.02 if self.t is None else min(0.1, now - self.t)
        self.t = now
        self.acc, self.gyro = acc, gyr
        # gravity seen from a rotating body turns the other way: dg/dt = -w x g
        g = self.g - np.cross(gyr, self.g) * dt
        a = np.linalg.norm(acc)
        if 0.5 < a < 1.5:                       # trust the accelerometer only when not shaken
            g = (1 - self.k) * g + self.k * (-acc / a)
        self.g = g / np.linalg.norm(g)
        return self.g, self.gyro

    def lean(self):
        """(forward, left) lean in degrees"""
        return (math.degrees(math.asin(max(-1, min(1, -self.g[1])))),
                math.degrees(math.asin(max(-1, min(1, self.g[0])))))

    def shake(self):
        """how hard PIP is being jolted (g away from 1 g); taps and pick-ups show up here"""
        return abs(float(np.linalg.norm(self.acc)) - 1.0)


def calibrate_bias(chip, seconds=2.0):
    """average gyro reading while PIP stands still"""
    vals = []
    t0 = time.monotonic()
    while time.monotonic() - t0 < seconds:
        vals.append(chip.read()[1])
        time.sleep(0.005)
    return np.mean(vals, axis=0)
