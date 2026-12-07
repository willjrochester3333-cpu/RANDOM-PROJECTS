# Code for PIP Mini's Raspberry Pi

Scripts that run on the robot's Raspberry Pi 5, to test each part as you wire it
([`docs/WIRING.md`](../docs/WIRING.md)).

| script | tests | needs |
|---|---|---|
| [`led_test.py`](led_test.py) | the eye LED strip: every LED, the colour order, white, PIP's mood colours, a rainbow and a smooth fade | an addressable 5 V strip on Pi pin 19; SPI switched on |

## LED strip test

### On the bench, before PIP's power is built

For this test, a **short piece** of strip can take its 5 V from the Pi itself, with the Pi on
its own USB-C power supply.  **Shut the Pi down and unplug it before you connect or move any
wire**: a wire brushing across the header can short 5 V to ground.

| strip wire | Pi pin |
|---|---|
| 5V | pin 2 or 4 (5 V), **never** pin 1 or 17 (those are 3.3 V) |
| GND | pin 34 (GND) |
| DIN | pin 19 (GPIO 10) |

Use about 8 LEDs, at the default 30 % brightness: under 0.15 A.  Never connect the whole
roll to the Pi: a long strip can draw several amps, and the Pi's power cuts out.  In the robot,
the strip's 5V moves to WAGO W5 (the servo supply; see [`docs/WIRING.md`](../docs/WIRING.md)).

### Running it

Paste these into the Pi's terminal (Raspberry Pi OS Lite is fine; pasting is easiest over SSH
from your computer).

Once: install the SPI module, switch SPI on and restart the Pi:

```bash
sudo apt update && sudo apt install -y python3-spidev && sudo raspi-config nonint do_spi 0 && sudo reboot
```

After the Pi has restarted and you've logged back in, download the test:

```bash
wget -O ~/led_test.py https://raw.githubusercontent.com/willjrochester3333-cpu/RANDOM-PROJECTS/claude/funny-tesla-vlfkab/pip-robot/pi/led_test.py
```

Power the strip (the Pi's 5 V on the bench, or the battery in the robot) and run the test, with
the number of LEDs on your piece of strip in place of 8:

```bash
python3 ~/led_test.py --count 8
```

It goes through six steps and waits for Enter between some of them.  Each step prints what you
should see and what to check if you don't.  Options:
- `--auto` runs every step without waiting;
- `--order RGB` if red and green come out swapped (`GRBW` for an SK6812 RGBW strip);
- `--brightness 0.3` is the default, PIP's cap;
- `--off` only switches every LED off.

Ctrl+C at any time switches the strip off.

### If something goes wrong

- **The Pi's power light goes out, or the Pi restarts, as you plug the strip in:** unplug it
  straight away.  The strip is shorting or overloading the Pi's 5 V:
  - its 5V and GND wires are swapped, or the bare ends touch each other;
  - its 5V wire is on a 3.3 V pin (1 or 17) instead of a 5 V pin (2 or 4);
  - it is a long strip, not a short piece;
  - it was plugged in while the Pi was on, and a wire touched the wrong pins on the way.

  With the strip unplugged, a multimeter on its continuity (beep) setting across the strip's
  5V and GND wires should **not** beep.  If it beeps, those wires or the cut end are shorted.
- **The strip shows random colours, then goes dark when you connect DIN:** that's normal.  With
  DIN loose the LEDs pick up noise; once it's on pin 19 they stay dark until the test sends
  colours.
- **Nothing lights during the test:** the test prints what to check at the first step.
- **The strip has a USB plug or came with its own little controller box:** it's probably not the
  kind this test drives.  Check what's printed on the strip (see `docs/WIRING.md` section 3).

It uses only the `spidev` module, which Raspberry Pi OS includes (if not:
`sudo apt install python3-spidev`).  If it can't open the SPI device, add yourself to the
`spi` group (`sudo usermod -aG spi $USER`, then log out and back in).

The script was checked here against a stand-in for the SPI port (the bytes it sends decode back
to the right colours and timing), not yet on a real Pi and strip.
