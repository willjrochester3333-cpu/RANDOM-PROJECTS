# Code for PIP Mini's Raspberry Pi

Everything that runs on the robot's Raspberry Pi 5.  **How to install it, set it up and run it:
[`docs/SOFTWARE.md`](../docs/SOFTWARE.md).**

| what | where |
|---|---|
| install everything (run as your normal user) | `bash install.sh` ([`install.sh`](install.sh)) |
| PIP's brain: motion, vision, voice, feelings, behaviours | [`pipmini/`](pipmini/) (`python3 -m pipmini`) |
| set-up and test tools: check, calibrate, enroll, teach, mic_test, say, speed | [`pipmini/tools/`](pipmini/tools/) |
| the trained models and their test results | [`models/`](models/) (made in [`train/`](../train/)) |
| unit tests (`python3 -m pytest tests`) | [`tests/`](tests/) |
| the eye LED test, below | [`led_test.py`](led_test.py) |

## Testing parts as you wire them

| script | tests | needs |
|---|---|---|
| [`led_test.py`](led_test.py) | the eye LED strip: every LED, the colour order, white, PIP's mood colours, a rainbow and a smooth fade | an addressable 5 V strip on Pi pin 19; SPI switched on |
| `python3 -m pipmini.tools.check` | every part, one at a time (servos, IMU, sonar, LEDs, laser, camera, microphone, speaker) | `bash install.sh` first |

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

### Or power the strip from its own battery (better)

A separate 5 V battery keeps the strip's current off the Pi completely, as in the robot.  The
Pi keeps its own USB-C supply, and only the data wire and a ground wire go to the Pi.

| wire | goes to |
|---|---|
| battery + | strip 5V, joined in a WAGO.  **Never to any Pi pin.** |
| battery − | strip GND **and** a jumper to Pi pin 34, all three in one WAGO |
| strip DIN | Pi pin 19 (GPIO 10) |

- **The grounds must be joined.**  The Pi's data signal is measured against its own ground;
  without the jumper to pin 34 the strip gets nonsense or nothing.
- **Which battery:**
  - a USB power bank, through a USB cable cut and stripped (red is +5 V, black is −; tape the
    other wires off), or a USB-to-screw-terminal adapter;
  - 3 AA or AAA alkaline cells in a holder (4.5 V);
  - 4 rechargeable NiMH AA cells (4.8 V).

  **Not** 4 alkaline AAs (6 V, over the strip's 5.3 V limit), not a 9 V battery, and not PIP's
  2S LiPo on its own (7.4 V): in the robot that goes through the 5 V UBEC first.
- **Power banks switch themselves off** when very little current is drawn: a dark strip takes
  only about 1 mA per LED.  If the strip goes dead after a while, that's why.  Some banks have
  an always-on mode (often a double press of the button); AA cells never switch off.
- **Order:** connect the battery to the strip before you start the test, and stop the test (or
  run it with `--off`) before you unplug the battery.  The data wire shouldn't drive a strip
  that has no power.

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

Power the strip (the Pi's 5 V or its own battery on the bench, PIP's battery in the robot) and
run the test, with the number of LEDs on your piece of strip in place of 8:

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
- **On its own battery, the strip goes dark after a while:** the power bank has switched
  itself off because the strip draws so little (see above).
- **On its own battery, nothing lights or the colours are random:** the battery's − isn't
  joined to Pi pin 34.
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
