# Code for PIP Mini's Raspberry Pi

Scripts that run on the robot's Raspberry Pi 5, to test each part as you wire it
([`docs/WIRING.md`](../docs/WIRING.md)).

| script | tests | needs |
|---|---|---|
| [`led_test.py`](led_test.py) | the eye LED strip: every LED, the colour order, white, PIP's mood colours, a rainbow and a smooth fade | an addressable 5 V strip on Pi pin 19; SPI switched on |

## LED strip test

Copy this folder to the Pi.  Then switch SPI on once and reboot:

```bash
sudo raspi-config nonint do_spi 0
```

```bash
sudo reboot
```

Plug the battery in, so the strip has its 5 V, and run the test with the number of LEDs on your
piece of strip:

```bash
python3 led_test.py --count 8
```

It goes through six steps and waits for Enter between some of them.  Each step prints what you
should see and what to check if you don't.  Options:
- `--auto` runs every step without waiting;
- `--order RGB` if red and green come out swapped (`GRBW` for an SK6812 RGBW strip);
- `--brightness 0.3` is the default, PIP's cap;
- `--off` only switches every LED off.

Ctrl+C at any time switches the strip off.

It uses only the `spidev` module, which Raspberry Pi OS includes (if not:
`sudo apt install python3-spidev`).  If it can't open the SPI device, add yourself to the
`spi` group (`sudo usermod -aG spi $USER`, then log out and back in).

The script was checked here against a stand-in for the SPI port (the bytes it sends decode back
to the right colours and timing), not yet on a real Pi and strip.
