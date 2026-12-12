"""
servos.py - the 16 servos on the PCA9685 board (I2C address 0x40, pins 3 and 5).

Joint angles (degrees, the 3-D model's convention) become pulse widths with each servo's
direction and trim from calibration.json:

    pulse_us = 1500 + direction * (angle - centre) * 11.1 + trim

Safety built in:
- every target is clipped to the servo travel and to where printed parts would touch;
- each joint's speed is limited (no instant 180-degree jumps);
- relax() stops the pulses so the servos go limp (after a fall, or on Ctrl+C);
- the board's output-enable pin (GPIO 17) keeps the servos off until the first command;
- at switch-on (and after relax) the servos start one at a time, legs first, 60 ms apart, so 16
  servos don't all lurch at once and pull the battery down.
"""
import atexit
import time

from .. import config as C

MODE1, MODE2, PRESCALE, LED0_ON_L, ALL_LED_OFF_H = 0x00, 0x01, 0xFE, 0x06, 0xFD
OSC_HZ = 25_000_000


def angle_to_us(joint, angle, cal):
    centre = C.CENTRE[C.kind(joint)]
    us = 1500.0 + cal["direction"][joint] * (angle - centre) * C.US_PER_DEG + cal["trim_us"][joint]
    return min(max(us, C.PULSE_MIN_US), C.PULSE_MAX_US)


def us_to_angle(joint, us, cal):
    centre = C.CENTRE[C.kind(joint)]
    return centre + (us - 1500.0 - cal["trim_us"][joint]) / (C.US_PER_DEG * cal["direction"][joint])


class PCA9685:
    """minimal driver: 50 Hz, one 12-bit pulse per channel"""

    def __init__(self, bus=C.I2C_BUS, addr=C.PCA9685_ADDR, hz=C.SERVO_HZ, smbus=None):
        if smbus is None:
            from smbus2 import SMBus
            smbus = SMBus(bus)
        self.bus, self.addr, self.hz = smbus, addr, hz
        prescale = int(round(OSC_HZ / (4096.0 * hz))) - 1
        self.bus.write_byte_data(addr, MODE1, 0x10)          # sleep to set the prescaler
        self.bus.write_byte_data(addr, PRESCALE, prescale)
        self.bus.write_byte_data(addr, MODE2, 0x04)          # totem-pole outputs
        self.bus.write_byte_data(addr, MODE1, 0x20)          # wake, register auto-increment
        time.sleep(0.001)
        self.period_us = 1e6 / (OSC_HZ / (4096.0 * (prescale + 1)))
        self.all_off()          # pulses left from an earlier run would all restart at once

    def set_us(self, channel, us):
        ticks = int(round(us / self.period_us * 4096.0))
        ticks = min(max(ticks, 0), 4095)
        self.bus.write_i2c_block_data(self.addr, LED0_ON_L + 4 * channel, [0, 0, ticks & 0xFF, ticks >> 8])

    def set_many(self, pulses):
        """{channel: us}: consecutive channels go in one I2C write"""
        chans = sorted(pulses)
        i = 0
        while i < len(chans):
            j = i
            while j + 1 < len(chans) and chans[j + 1] == chans[j] + 1 and j - i < 6:
                j += 1
            data = []
            for c in chans[i:j + 1]:
                ticks = min(max(int(round(pulses[c] / self.period_us * 4096.0)), 0), 4095)
                data += [0, 0, ticks & 0xFF, ticks >> 8]
            self.bus.write_i2c_block_data(self.addr, LED0_ON_L + 4 * chans[i], data)
            i = j + 1

    def all_off(self):
        self.bus.write_byte_data(self.addr, ALL_LED_OFF_H, 0x10)


class Servos:
    """joint-angle interface to the servo board"""

    MAX_SPEED = 400.0          # deg/s per joint, a little under an SG90's no-load speed
    WAKE_GAP_S = 0.06          # a limp servo's first move can be a fast lurch at full current
    WAKE_ORDER = ["knee.L", "knee.R", "hip_pitch.L", "hip_pitch.R", "ankle.L", "ankle.R",
                  "hip_roll.L", "hip_roll.R", "hip_yaw.L", "hip_yaw.R",
                  "neck_pitch", "head_pitch", "head_yaw", "arm.L", "arm.R", "jaw"]

    def __init__(self, board=None, cal=None, enable_gpio=C.SERVO_OE_GPIO):
        self.cal = cal or C.load_calibration()
        self.board = board if board is not None else PCA9685()
        self.angles = {}
        self.t_last = None
        self.next_wake = 0.0
        self.oe = None
        if enable_gpio is not None and board is None:
            try:
                from gpiozero import DigitalOutputDevice
                self.oe = DigitalOutputDevice(enable_gpio, active_high=False, initial_value=False)
            except Exception:
                self.oe = None          # OE not wired or gpiozero missing: outputs stay enabled
        if board is None:
            atexit.register(self.close)  # however a program ends (Ctrl+C too), the servos go limp

    def move(self, targets, dt=None):
        """targets: {joint: deg}; clipped to safe ranges and speed-limited"""
        now = time.monotonic()
        if dt is None:
            dt = 0.02 if self.t_last is None else min(0.1, now - self.t_last)
        self.t_last = now
        safe = C.clamp_pose(targets)
        asleep = [j for j in safe if j not in self.angles]
        if asleep and now >= self.next_wake - 0.005:  # wake the next limp servo (5 ms slack for tick jitter)
            order = {j: i for i, j in enumerate(self.WAKE_ORDER)}
            first = min(asleep, key=lambda j: order.get(j, len(order)))
            self.angles[first] = None
            self.next_wake = now + self.WAKE_GAP_S
        pulses = {}
        for j, a in safe.items():
            if j not in self.angles:
                continue                              # still limp: its turn comes shortly
            prev = self.angles[j]
            if prev is not None:
                step = self.MAX_SPEED * dt
                a = min(max(a, prev - step), prev + step)
            self.angles[j] = a
            pulses[C.CHANNEL[j]] = angle_to_us(j, a, self.cal)
        self.board.set_many(pulses)
        if self.oe is not None and not self.oe.value:
            self.oe.on()
        return safe

    def relax(self):
        """servos limp: no more pulses (they stop holding)"""
        self.board.all_off()
        self.angles.clear()
        self.next_wake = 0.0
        if self.oe is not None:
            self.oe.off()

    def close(self):
        try:
            self.relax()
        except Exception:
            pass
