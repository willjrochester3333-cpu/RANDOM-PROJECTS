"""
mock.py - stand-ins for every part, for tests and for running the brain on any computer.

They record what they are asked to do, and tests can feed them sensor readings.
"""
import numpy as np

from .. import config as C


class MockServos:
    def __init__(self):
        self.angles, self.history, self.relaxed = {}, [], False

    def move(self, targets, dt=None):
        safe = C.clamp_pose(targets)
        self.angles.update(safe)
        self.history.append(dict(safe))
        self.history = self.history[-500:]
        self.relaxed = False
        return safe

    def relax(self):
        self.relaxed = True

    def close(self):
        pass


class MockIMU:
    def __init__(self):
        self.g = np.array([0.0, 0.0, -1.0])
        self.gyro = np.zeros(3)
        self.acc = np.array([0.0, 0.0, 1.0])

    def update(self):
        return self.g, self.gyro

    def lean(self):
        return (float(np.degrees(np.arcsin(np.clip(-self.g[1], -1, 1)))),
                float(np.degrees(np.arcsin(np.clip(self.g[0], -1, 1)))))

    def shake(self):
        return abs(float(np.linalg.norm(self.acc)) - 1.0)


class MockSonar:
    def __init__(self):
        self.distance = None

    def read(self):
        return self.distance


class MockLeds:
    def __init__(self, count=C.LED_COUNT):
        self.count, self.colours = count, []

    def show(self, colours):
        self.colours = list(colours)

    def close(self):
        pass


class MockLaser:
    def __init__(self):
        self.pulses = 0

    def pulse(self, seconds=0.034):
        self.pulses += 1
        return True

    def off(self):
        pass


class MockCamera:
    def __init__(self, size=C.CAMERA_SIZE):
        self.next = None
        self.size = size
        self.meta = {}

    def frame(self, fresh=False):
        if self.next is not None:
            return self.next
        w, h = self.size
        return np.full((h, w, 3), 90, np.uint8)


class MockMic:
    def __init__(self, rate=C.AUDIO_RATE, block=1280):
        self.rate, self.block, self.queue = rate, block, []

    def read(self):
        if self.queue:
            return self.queue.pop(0)
        return np.zeros(self.block, np.float32)


class MockSpeaker:
    def __init__(self):
        self.played, self.level, self.busy = [], 0.0, False

    def play(self, audio, rate, on_level=None, block_s=0.04):
        self.played.append((len(audio), rate))
        if on_level:
            on_level(0.0)


class MockScreen:
    def __init__(self):
        self.lines = ("", "")

    def text(self, line1, line2=""):
        self.lines = (line1, line2)


class MockRobot:
    kind = "mock"

    def __init__(self):
        self.servos, self.imu, self.sonar = MockServos(), MockIMU(), MockSonar()
        self.leds, self.laser, self.camera = MockLeds(), MockLaser(), MockCamera()
        self.mic, self.speaker, self.screen = MockMic(), MockSpeaker(), MockScreen()
        self.missing = {}

    def close(self):
        pass
