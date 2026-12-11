"""
devices.py - the small parts: ultrasonic sensor, LED strip, laser, screen, camera, sound.

Each class talks to the real part on the Pi.  The libraries they need are imported only when
the part is opened, so the rest of pipmini works (and is tested) on any computer.
"""
import math
import os
import subprocess
import threading
import time

import numpy as np

from .. import config as C


# ------------------------------------------------------------------ HC-SR04 ultrasonic
class Sonar:
    """distance straight ahead of the chest, in metres (None when nothing echoes back)"""

    def __init__(self, trig=C.SONAR_TRIG, echo=C.SONAR_ECHO):
        from gpiozero import DistanceSensor
        self.dev = DistanceSensor(echo=echo, trigger=trig, max_distance=2.0, queue_len=3)

    def read(self):
        d = self.dev.distance
        return None if d is None or d >= 1.99 else float(d)

    def close(self):
        self.dev.close()


# ------------------------------------------------------------------ LED strip on SPI (pin 19)
class LedStrip:
    """WS2812B-type strip driven by the SPI port; see pi/led_test.py for how the bits work"""
    ONE, ZERO = 0xF8, 0xC0

    def __init__(self, count=C.LED_COUNT, order=C.LED_ORDER, brightness=C.LED_BRIGHTNESS, device=C.LED_SPI):
        import spidev
        self.count, self.order = count, order.lower()
        gamma = [round(255 * (i / 255) ** 2.2) for i in range(256)]
        enc = [bytes(self.ONE if v & (0x80 >> i) else self.ZERO for i in range(8)) for v in range(256)]
        self.level = [enc[round(gamma[v] * brightness)] for v in range(256)]
        bus, dev = (int(x) for x in device.split("spidev")[-1].split("."))
        self.spi = spidev.SpiDev()
        self.spi.open(bus, dev)
        self.spi.mode = 0
        self.spi.max_speed_hz = 6_400_000

    def show(self, colours):
        out = bytearray(8)
        for i in range(self.count):
            r, g, b = colours[i] if i < len(colours) else (0, 0, 0)
            ch = {"r": r, "g": g, "b": b, "w": 0}
            for c in self.order:
                out += self.level[int(min(255, max(0, ch[c])))]
        out += bytes(8)
        self.spi.writebytes2(out)

    def close(self):
        try:
            self.show([])
        finally:
            self.spi.close()


# ------------------------------------------------------------------ laser (through the MOSFET board)
class Laser:
    """the laser may only flash, never stay on: each pulse is capped at 50 ms, and at most 5
    pulses a second.  vision/laser_depth.py also keeps it off while a face is in view."""
    MAX_ON_S, MAX_PER_S = 0.05, 5

    def __init__(self, gpio=C.LASER_GPIO):
        from gpiozero import DigitalOutputDevice
        self.pin = DigitalOutputDevice(gpio, initial_value=False)
        self.times = []
        self.lock = threading.Lock()

    def pulse(self, seconds=0.034):
        """switch on for one camera frame; returns False if the rate limit says no"""
        now = time.monotonic()
        with self.lock:
            self.times = [t for t in self.times if now - t < 1.0]
            if len(self.times) >= self.MAX_PER_S:
                return False
            self.times.append(now)
            self.pin.on()
            threading.Timer(min(seconds, self.MAX_ON_S), self.pin.off).start()
        return True

    def off(self):
        self.pin.off()

    def close(self):
        self.pin.off()
        self.pin.close()


# ------------------------------------------------------------------ optional 0.91" OLED (I2C bus 2)
class Screen:
    def __init__(self):
        from luma.core.interface.serial import i2c
        from luma.oled.device import ssd1306
        self.dev = ssd1306(i2c(port=C.OLED_BUS, address=C.OLED_ADDR), width=128, height=32)

    def text(self, line1, line2=""):
        from luma.core.render import canvas
        with canvas(self.dev) as draw:
            draw.text((0, 0), line1[:21], fill="white")
            draw.text((0, 16), line2[:21], fill="white")


# ------------------------------------------------------------------ camera
class Camera:
    """RGB frames (H, W, 3) uint8 from the OV5647 via picamera2.  .meta holds the last frame's
    exposure (ExposureTime, microseconds) and AnalogueGain: the light model needs them."""

    def __init__(self, size=C.CAMERA_SIZE):
        from picamera2 import Picamera2
        self.cam = Picamera2()
        cfg = self.cam.create_video_configuration(main={"size": size, "format": "RGB888"},
                                                  controls={"FrameRate": 30})
        self.cam.configure(cfg)
        self.cam.start()
        self.meta = {}
        time.sleep(0.5)

    def frame(self, fresh=False):
        """the next frame; fresh=True waits for one whose exposure started after this call
        (the laser needs that: an older frame queued up would not show the dot)"""
        req = None
        if fresh:
            try:
                req = self.cam.capture_request(flush=True)
            except TypeError:                         # older picamera2: drop the queued frames by hand
                for _ in range(2):
                    self.cam.capture_request().release()
        if req is None:
            req = self.cam.capture_request()
        try:
            arr = req.make_array("main")
            self.meta = req.get_metadata()
        finally:
            req.release()
        # picamera2's "RGB888" is stored B, G, R in memory; flip to R, G, B
        return arr[:, :, ::-1].copy()

    def close(self):
        self.cam.stop()


# ------------------------------------------------------------------ sound
class Microphone:
    """16 kHz mono blocks from the USB sound card"""

    def __init__(self, rate=C.AUDIO_RATE, block=1280, device=None):
        import sounddevice as sd
        self.rate, self.block = rate, block
        self.stream = sd.InputStream(samplerate=rate, channels=1, dtype="int16", blocksize=block, device=device)
        self.stream.start()

    def read(self):
        data, _ = self.stream.read(self.block)
        return data[:, 0].astype(np.float32) / 32768.0

    def close(self):
        self.stream.stop()
        self.stream.close()


class Speaker:
    """plays float32 audio; reports the loudness so the jaw can follow the speech"""

    def __init__(self, device=None):
        self.device = device
        self.level = 0.0
        self.busy = False

    def play(self, audio, rate, on_level=None, block_s=0.04):
        import sounddevice as sd
        self.busy = True
        try:
            n = int(rate * block_s)
            with sd.OutputStream(samplerate=rate, channels=1, dtype="float32", device=self.device) as out:
                for i in range(0, len(audio), n):
                    chunk = audio[i:i + n].astype(np.float32)
                    self.level = float(np.sqrt(np.mean(chunk ** 2))) if len(chunk) else 0.0
                    if on_level:
                        on_level(self.level)
                    out.write(chunk.reshape(-1, 1))
        finally:
            self.level = 0.0
            self.busy = False
            if on_level:
                on_level(0.0)


def cpu_temperature():
    try:
        with open("/sys/class/thermal/thermal_zone0/temp") as f:
            return int(f.read()) / 1000.0
    except OSError:
        return None


def battery_volts():
    """PIP has no battery monitor wired; return None (the LiPo alarm beeps instead)"""
    return None
