#!/usr/bin/env python3
"""
led_test.py - test PIP Mini's eye LED strip from the Raspberry Pi 5.

For an addressable 5 V strip (WS2812B, SK6812 or similar), wired as in docs/WIRING.md
section 3:
    strip DIN -> WAGO W7 -> Pi pin 19 (GPIO 10, SPI MOSI)
    strip GND -> WAGO W6 -> Pi pin 34
    strip 5V  -> WAGO W5 -> the PCA9685's spare V+ (the 5 V servo supply, not the Pi's)

Before the first run, switch SPI on and reboot:
    sudo raspi-config nonint do_spi 0     (or add dtparam=spi=on to /boot/firmware/config.txt)
    sudo reboot

Then, with the battery plugged in so the strip has power:
    python3 led_test.py --count 8           # 8 = the number of LEDs on your piece of strip
    python3 led_test.py --count 8 --auto    # run every step without waiting for Enter
    python3 led_test.py --count 8 --off     # just switch every LED off

It needs only the spidev module, which Raspberry Pi OS includes (if not:
sudo apt install python3-spidev).  Ctrl+C at any time switches the strip off.

How it talks to the strip: the Pi 5 has no simple way to time the strip's 1.25 us bits from
Python, so the SPI port does it.  At about 6.4 MHz one SPI byte lasts 1.25 us, and each byte
stands for one bit of colour: 0xF8 (high for about 0.8 us, then low) is a 1, 0xC0 (high for
about 0.3 us) is a 0.  Every byte ends low, so a small pause between bytes only stretches the
low part, which the strip doesn't mind.  The Pi5Neo library works the same way.
"""
import argparse
import colorsys
import glob
import math
import os
import sys
import time

SPI_HZ = 6_400_000             # one SPI byte = one colour bit, 1.25 us
ONE, ZERO = 0xF8, 0xC0         # WS2812 "1" and "0"
LEAD, TAIL = 8, 8              # zero bytes (data line low) before and after the colours
MAX_BYTES = 4096               # spidev's largest single transfer: about 170 LEDs
LATCH_S = 0.001                # data low this long and the strip shows the new colours

ENC = [bytes(ONE if v & (0x80 >> i) else ZERO for i in range(8)) for v in range(256)]
GAMMA = [round(255 * (i / 255) ** 2.2) for i in range(256)]   # even-looking fades

# PIP's moods: the same colours as the eye ring in the renders (blender/build_pip.py MOODS)
MOODS = {
    "neutral": "#FFC10E",
    "happy": "#FF9A00",
    "curious": "#1FC8F0",
    "listening": "#2F6BFF",
    "scanning": "#FF2A1F",
    "sleepy": "#7048F0",
    "love": "#FF3D8B",
}
ORDERS = ("GRB", "RGB", "GRBW", "RGBW")
MA_PER_LED = 60                # one LED at full white


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def find_device():
    """the SPI device the strip is on: /dev/spidev0.0 normally"""
    if os.path.exists("/dev/spidev0.0"):
        return "/dev/spidev0.0"
    found = sorted(glob.glob("/dev/spidev*.0"))
    return found[0] if found else None


class Strip:
    """an addressable LED strip on the Pi's SPI MOSI pin"""

    def __init__(self, count, order="GRB", brightness=0.3, device=None):
        import spidev
        self.count = count
        self.order = order.lower()
        # brightness scales the light itself (after the gamma curve), so the current scales with it
        self.level = [ENC[round(GAMMA[v] * brightness)] for v in range(256)]
        self.pixels = [(0, 0, 0, 0)] * count
        bus, dev = (int(x) for x in device.split("spidev")[-1].split("."))
        self.spi = spidev.SpiDev()
        self.spi.open(bus, dev)
        self.spi.mode = 0
        self.spi.max_speed_hz = SPI_HZ

    def __setitem__(self, i, colour):
        r, g, b, *w = colour
        self.pixels[i] = (r, g, b, w[0] if w else 0)

    def fill(self, colour):
        for i in range(self.count):
            self[i] = colour

    def show(self):
        out = bytearray(LEAD)
        for r, g, b, w in self.pixels:
            ch = {"r": r, "g": g, "b": b, "w": w}
            for c in self.order:
                out += self.level[int(ch[c])]
        out += bytes(TAIL)
        self.spi.writebytes2(out)
        time.sleep(LATCH_S)

    def off(self):
        self.fill((0, 0, 0))
        self.show()

    def close(self):
        try:
            self.off()
        finally:
            self.spi.close()


# ---------------------------------------------------------------------------- the test steps
def wait(args, secs, prompt="  press Enter for the next step"):
    if args.auto:
        time.sleep(secs)
    else:
        input(prompt)


def step(title, see):
    print(f"\n== {title}")
    for line in see:
        print("   " + line)


def walk(strip, args):
    step("1. One LED at a time",
         ["A dim white dot walks along the strip, from the end with the wires.",
          "It should reach every LED.  If it stops early, the strip is cut or broken there.",
          "If LEDs past the last number stay lit, your strip is longer than --count.",
          "If nothing lights: check DIN goes to pin 19 and GND to pin 34, the strip has 5 V,",
          "and its arrows point away from the wires."])
    for i in range(strip.count):
        strip.fill((0, 0, 0))
        strip[i] = (140, 140, 140)
        strip.show()
        print(f"   LED {i + 1} of {strip.count}", end="\r", flush=True)
        time.sleep(0.4)
    print()
    strip.off()


def colour_order(strip, args):
    step("2. Colour order",
         ["The whole strip turns red, then green, then blue.",
          "If the colours come out swapped (green when it says red), try --order RGB."])
    for name, c in (("red", (255, 0, 0)), ("green", (0, 255, 0)), ("blue", (0, 0, 255))):
        strip.fill(c)
        strip.show()
        print(f"   now: {name}")
        wait(args, 1.5)
    strip.off()


def white(strip, args):
    step("3. White",
         [f"Every LED white at {args.brightness:.0%}: about {strip.count * MA_PER_LED * args.brightness:.0f} mA.",
          "It should look white.  If the far end looks yellow or pink, or it flickers, the 5 V",
          "supply is sagging: check the strip's 5V and GND wires (W5 and W6 in the robot), or the",
          "battery is flat.  If the first LED flickers, see the diode tip",
          "in docs/WIRING.md."])
    strip.fill((0, 0, 0, 255) if "w" in strip.order else (255, 255, 255))
    strip.show()
    wait(args, 2.0)
    strip.off()


def moods(strip, args):
    step("4. PIP's moods", ["Each mood colour in turn, the same as in the renders."])
    for name, h in MOODS.items():
        strip.fill(hex_rgb(h))
        strip.show()
        print(f"   {name:10s} {h}")
        time.sleep(1.5)
    strip.off()


def rainbow(strip, args, secs=6.0):
    step("5. Rainbow", ["A rainbow runs round the strip for a few seconds: the colours should",
                        "move smoothly, with no LED stuck or flashing."])
    t0 = time.time()
    while time.time() - t0 < secs:
        t = time.time() - t0
        for i in range(strip.count):
            r, g, b = colorsys.hsv_to_rgb((i / max(strip.count, 1) + t / 3) % 1.0, 1.0, 1.0)
            strip[i] = (int(r * 255), int(g * 255), int(b * 255))
        strip.show()
        time.sleep(0.02)
    strip.off()


def breathe(strip, args, secs=6.0):
    step("6. Breathing", ["The 'listening' blue fades slowly up and down: the fade should be",
                          "smooth, with no steps or flicker near dark."])
    c = hex_rgb(MOODS["listening"])
    t0 = time.time()
    while time.time() - t0 < secs:
        k = 0.5 - 0.5 * math.cos(2 * math.pi * (time.time() - t0) / 3.0)
        strip.fill(tuple(int(v * k) for v in c))
        strip.show()
        time.sleep(0.02)
    strip.off()


def main():
    ap = argparse.ArgumentParser(description="Test PIP Mini's eye LED strip (addressable, on Pi pin 19).")
    ap.add_argument("--count", type=int, default=8, help="LEDs on your piece of strip (default 8)")
    ap.add_argument("--brightness", type=float, default=0.3,
                    help="0 to 1 (default 0.3, PIP's cap: 60 mA per LED at full white)")
    ap.add_argument("--order", default="GRB", choices=ORDERS,
                    help="colour order: GRB for WS2812B, GRBW for SK6812 RGBW (default GRB)")
    ap.add_argument("--device", help="SPI device (default /dev/spidev0.0)")
    ap.add_argument("--auto", action="store_true", help="don't wait for Enter between steps")
    ap.add_argument("--off", action="store_true", help="only switch every LED off")
    args = ap.parse_args()

    if not 1 <= args.count or LEAD + TAIL + args.count * 8 * len(args.order) > MAX_BYTES:
        sys.exit("--count must be between 1 and about 170")
    if not 0.0 <= args.brightness <= 1.0:
        sys.exit("--brightness must be between 0 and 1")
    if args.brightness > 0.3:
        print(f"Note: {args.brightness:.0%} is above PIP's 30 % cap.  Fine on the bench; in the robot "
              "the strip shares the servos' 5 V supply.")

    try:
        import spidev  # noqa: F401
    except ImportError:
        sys.exit("The spidev module is missing: sudo apt install python3-spidev")
    device = args.device or find_device()
    if not device or not os.path.exists(device):
        sys.exit("No SPI device found.  Switch SPI on and reboot:\n"
                 "    sudo raspi-config nonint do_spi 0\n"
                 "    sudo reboot\n"
                 "(or add dtparam=spi=on to /boot/firmware/config.txt)")
    try:
        strip = Strip(args.count, args.order, args.brightness, device)
    except PermissionError:
        sys.exit(f"No permission to open {device}.  Add yourself to the spi group, then log out and "
                 "back in:\n    sudo usermod -aG spi $USER\n(or run this with sudo)")

    print(f"LED strip test: {args.count} LEDs, {args.order}, brightness {args.brightness:.0%}, on {device}")
    try:
        if args.off:
            strip.off()
            print("All off.")
            return
        for test in (walk, colour_order, white, moods, rainbow, breathe):
            test(strip, args)
        print("\nDone: all off.  If every step looked right, the strip and its wiring are good.")
    except (KeyboardInterrupt, EOFError):
        print("\nStopped: all off.")
    finally:
        strip.close()


if __name__ == "__main__":
    main()
