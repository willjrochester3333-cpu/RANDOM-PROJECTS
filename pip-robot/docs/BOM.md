# PIP Mini: bill of materials

Every part PIP Mini needs, where it goes, and how it connects **without soldering**.  Parts you already have count as £0: the Raspberry Pi 5, the 9 g servos, the microphone, the speaker, the laser and the LEDs.  **For now every other electronic part counts as yours too**, so the bill below is the build itself: printing filament, screws and cable ties.  The electronics keep their prices in the list, ready for working out the total later.

Prices are single-unit UK prices including VAT, seen in December 2026 at the linked shop.  They change often, so check before you buy.  *Estimate* means I found no listing to check.  The same list is in [`BOM.csv`](BOM.csv) (regenerate this page with `python make_bom.py`).  How it all plugs together: [`WIRING.md`](WIRING.md).

Tiers:
- **buy**: the build's own parts.
- **basic**: workshop basics; skip any you already own.
- **yours for now**: electronics counted as yours for now, priced for the total later.
- **optional**: nice to have.

## Totals

| | Total |
|---|---|
| **The build**: white and orange PLA, yellow TPU, from one shop with free delivery | **£53.00** |
| Workshop basics: M2 screws and cable ties (skip any you already have) | £5.99 |
| **The build, everything new** | **£58.99** |
| *Electronics: counted as yours for now* (if all bought new, before postage) | *£82.72* |
| *Optional: Raspberry Pi Active Cooler, if your Pi 5 has none* | *+£5.00* |

Your own parts (Raspberry Pi 5, 16 × 9 g servos, microphone, speaker, laser, LED strip) count as £0.  The electronics' prices are in *italics*: they are not in the build total.

## Brain

| # | Part | Qty | Each | Line | Tier | Goes | Connects with |
|---|---|---|---|---|---|---|---|
| 1 | Raspberry Pi 5 (yours) | 1 | yours | £0 | yours | chest: stands upright at the back | 5 V from UBEC A into header pins 2 + 4, GND pins 6 + 14; camera ribbon; USB |
| 2 | microSD card 32 GB or more with Raspberry Pi OS (yours) | 1 | yours | £0 | yours | in the Pi | push in |
| 3 | [Raspberry Pi Active Cooler](https://www.raspberrypi.com/products/active-cooler/) | 1 | £5.00 *(list price)* | *£5.00* | optional | on the Pi under the chest vents | push pins + fan plug on the Pi |

## Senses

| # | Part | Qty | Each | Line | Tier | Goes | Connects with |
|---|---|---|---|---|---|---|---|
| 4 | [Arducam 5 MP OV5647 mini camera module](https://uk.robotshop.com/products/arducam-5-mp-mini-camera-ov5647-1080p-raspberry-pi) | 1 | £6.45 *(sale price)* | *£6.45* | yours for now | face, behind the eye ring | ribbon cable to the Pi |
| 5 | [Raspberry Pi 5 camera cable, 22-pin to 15-pin, 300 mm](https://cpc.farnell.com/c/education-maker-hobbyist-electronics/single-board-computers-microcontrollers/raspberry-pi/raspberry-pi-cameras-accessories/raspberry-pi-camera-cables) | 1 | £1.99 *(£1.66 + VAT)* | *£1.99* | yours for now | from the Pi up the neck to the camera | push-in ribbon, latches at both ends |
| 6 | [Ultrasonic sensor HC-SR04, 3.3 V-tolerant](https://www.kitronik.co.uk/46114-ultrasonic-distance-sensor-hc-sr04-3v3-tolerant.html) | 1 | £4.20 *(£3.50 + VAT)* | *£4.20* | yours for now | chest front: its two cans look out of the chest | 4 female jumpers to the Pi |
| 7 | [MPU-6050 IMU (GY-521), header pins already soldered](https://switchelectronics.co.uk/products/gy-521-mpu-6050-3-axis-gyroscope-accelerometer-gyro-module) | 1 | £4.78 *(check the pins are fitted)* | *£4.78* | yours for now | chest floor, pins up | 4 female jumpers to the PCA9685's spare header |
| 8 | [Waveshare USB sound card (built-in mic, speaker amplifier, PH2.0 speaker socket)](https://thepihut.com/products/usb-sound-card-for-raspberry-pi-driver-free) | 1 | £7.70 | *£7.70* | yours for now | head, under the hood | USB extension to the Pi; speaker plugs in |
| 9 | Microphone (yours) | 1 | yours | £0 | yours | optional: the sound card has a mic built in | a USB mic plugs into the Pi |

## Face and voice

| # | Part | Qty | Each | Line | Tier | Goes | Connects with |
|---|---|---|---|---|---|---|---|
| 10 | Speaker (yours) | 1 | yours | £0 | yours | head, under the top grille | PH2.0 plug into the sound card (see the notes if yours has another plug) |
| 11 | Laser module (yours) | 1 | yours | £0 | yours | face, 25 mm beside the camera lens, in a printed clip | its two wires into the MOSFET board's output screw terminal |
| 12 | [DFRobot Gravity MOSFET power controller (DFR0457)](https://uk.farnell.com/dfrobot/dfr0457/mosfet-power-controller/dp/2946078) | 1 | £3.52 *(£2.93 + VAT)* | *£3.52* | yours for now | left chest wall, above the WAGOs | 3-pin Gravity cable to the Pi (male-female jumpers), screw terminals for power and the laser |
| 13 | LED strip (yours), a short piece cut from its input end | 1 | yours | £0 | yours | round the eye ring (a new LED holder, not drawn yet) | addressable 5 V strip: its 3 wires into WAGOs W5–W7, then jumpers to the Pi |

## Motion: 16 servos on one board

| # | Part | Qty | Each | Line | Tier | Goes | Connects with |
|---|---|---|---|---|---|---|---|
| 14 | 9 g servos, SG90 or MG90S size (yours) | 16 | yours | £0 | yours | legs 10, neck 2, head turn 1, jaw 1, arms 2 | servo plugs onto the PCA9685 |
| 15 | [PCA9685 16-channel servo driver, generic blue board with all headers fitted](https://www.onbuy.com/gb/p/17016ch-pwmservoservo-driver-board-controller-iic-pca9685~p220379679/) | 1 | £6.80 *(including delivery)* | *£6.80* | yours for now | right chest wall, upright | female jumpers to the Pi (I²C); servo power into its screw terminal |

## Power

| # | Part | Qty | Each | Line | Tier | Goes | Connects with |
|---|---|---|---|---|---|---|---|
| 16 | [Gens Ace Soaring 2S 1000 mAh 30C LiPo, XT60 plug (69.5 × 34 × 11 mm, 63 g)](https://wheelspinmodels.co.uk/i/lipo-2s-7.4v-1000mah-30c-soaring-with-xt60-329016/) | 1 | £8.99 | *£8.99* | yours for now | slides into the backpack | XT60 plug |
| 17 | [USB 2S LiPo balance charger (XH-3P plug)](https://www.ypc.co.uk/product/jzk-7-4v-2s-lipo-balance-charger-with-xh-3p-plug/) | 1 | £5.99 | *£5.99* | yours for now | outside the robot, on a USB charger | balance plug |
| 18 | [1–8S LiPo low-voltage alarm](https://www.flyingtech.co.uk/product/1-8s-lipo-battery-tester-low-voltage-alarm/) | 1 | £4.50 | *£4.50* | yours for now | backpack, its display in the back window | onto the battery's balance plug |
| 19 | [Hobbywing UBEC 3 A, 5 V / 6 V jumper](https://www.ebay.co.uk/itm/313028054273) | 2 | £6.49 *(eBay UK seller)* | *£12.98* | yours for now | right chest wall: A powers the Pi, B the servos | input wires into the WAGOs; output lead into a WAGO (A) or the PCA9685's screw terminal (B) |
| 20 | [XT60 pigtail, 10 cm 14 AWG, the opposite gender to your battery's plug](https://www.flyingtech.co.uk/product/xt30-xt60-xt90-male-female-10cm-wired-pigtail-connectors/) | 1 | £2.40 *(top of the £1.80–£2.40 range)* | *£2.40* | yours for now | battery plug → fuse and WAGOs | plug, bare wire ends into WAGOs |
| 21 | [Mini blade inline fuse holder, 14 AWG leads](https://pro.maplin.co.uk/products/mini-blade-in-line-fuse-holder-20a) | 1 | £0.87 | *£0.87* | yours for now | between the XT60 + lead and the WAGO | bare leads into WAGOs |
| 22 | 7.5 A mini blade fuse | 1 | £0.50 *(estimate)* | *£0.50* | yours for now | in the fuse holder | push in |

## Wiring (all plug-in)

| # | Part | Qty | Each | Line | Tier | Goes | Connects with |
|---|---|---|---|---|---|---|---|
| 23 | [WAGO 221-413 lever connectors, pack of 10](https://uk.rs-online.com/web/p/standard-terminal-blocks/8837548) | 1 | £5.52 *(£4.60 + VAT)* | *£5.52* | yours for now | chest floor, left wall and chest top (8 to 10 used) | strip 11 mm and close the lever |
| 24 | [Jumper wires, female–female, 20 cm, pack of 40](https://pro.maplin.co.uk/products/40pcs-dupont-female-to-female-20cm-jumper-wire-connectors) | 1 | £1.27 | *£1.27* | yours for now | everywhere in the chest | push onto header pins |
| 25 | [Jumper wires, male–female, 20 cm, pack of 40](https://pro.maplin.co.uk/products/40pcs-dupont-male-to-female-20cm-jumper-wire-connectors) | 1 | £1.31 | *£1.31* | yours for now | MOSFET cable and spares | push into sockets and onto pins |
| 26 | [USB-A extension, 30 cm, right-angled plug](https://innov8wholesale.com/products/usb-2-0-type-a-male-to-female-extension-cable-for-printer-card-reader-keyboard-card-reader) | 1 | £2.95 | *£2.95* | yours for now | from the Pi's USB port up the neck to the sound card | plugs |

## Printing and screws

| # | Part | Qty | Each | Line | Tier | Goes | Connects with |
|---|---|---|---|---|---|---|---|
| 27 | [White PLA filament, 1.75 mm, 1.1 kg (123-3D own brand)](https://123-3d.co.uk/123-3D-Filament-white-1-75mm-PLA-1-1kg-i9722-t155214.html) | 1 | £16.00 *(5 % off was also offered)* | £16.00 | buy | about 181 g: chest, nose, hood, face plate, arm and thigh pods, brackets, battery door, eye ring, LED holder | printed |
| 28 | [Orange PLA filament, 1.75 mm, 1.1 kg (123-3D own brand)](https://www.123-3d.co.uk/123-3D-Filament-Orange-1-75mm-PLA-1-1kg-New-Improved-i9703-t26973.html) | 1 | £16.00 | £16.00 | buy | about 72 g: bill lip and tray, jaw and its arms, foot trays and walls, mittens | printed |
| 29 | [Yellow TPU 95A filament, 1.75 mm, 750 g (Polymaker PolyFlex)](https://www.123-3d.co.uk/Polymaker-PolyFlex-yellow-TPU95-filament-1-75mm-0-75kg-70109-PD01004-PM70109-i7629.html) | 1 | £21.00 *(free UK delivery over £30 at 123-3D)* | £21.00 | buy | about 23 g: the two soles, the bill pads and the mitten pads | printed |
| 30 | [M2 self-tapping screw set, 500 pieces](https://www.unmannedtechshop.co.uk/products/dronebuildr-philips-self-tapping-screw-set-500pc-m2-m2-3-m2-6-m3) | 1 | £3.95 | £3.95 | basic | shells, brackets and boards (the servos come with their own screws) | screwdriver |
| 31 | [Cable ties, 100 × 2.5 mm, pack of 100](https://kustompcs.co.uk/cases/cable-tidying/cable-ties-bases/cable-ties-black-pack-of-100-100mm-length-small) | 1 | £2.04 | £2.04 | basic | the neck harness and the chest wiring | pull tight |

## The build bill

- **One shop, no postage.**  All three filaments come from 123-3D, which delivers free in the UK over £30.
- **What the filament prints.**  PIP Mini's printed parts weigh about 275 g:
  - 181 g of white PLA;
  - 72 g of orange PLA;
  - 23 g of yellow TPU.

  The rest of each spool covers test prints, reprints and spare parts.  The print plan is in [`DESIGN.md`](DESIGN.md#shell-and-printing).
- **Cheaper, without TPU (about £37 plus basics):**
  - print the soles in orange PLA;
  - stick a [pack of rubber feet](https://www.ebay.com/itm/192216173640) (£4.69) under them for grip;
  - print the bill pads in orange PLA too.
- **Cheapest (about £21 plus basics):** print every part in white from one spool, and stick on the rubber feet.  PIP Mini loses its orange bill and feet but works the same.
- **TPU** prints on most printers if you go slowly (about 20–30 mm/s).  A direct-drive extruder makes it easiest.

## Electronics, for the total later

- Every electrical part is still in the list, with its price: **£82.72** if you bought them all new, before postage (plus £5 for the optional cooler).
- **Postage:** bought from all the shops linked above, it would add a lot, so group the order.  The PCA9685's price already includes delivery.  Maplin, which has the jumper wires, the fuse holder and a GY-521, delivers free over £35 (otherwise £3.49).  The generic parts (PCA9685, GY-521, HC-SR04, UBECs, XT60 lead, WAGOs, jumpers, USB lead) are also sold on eBay UK and Amazon UK, often with free delivery, at similar prices.
- **Don't skip the safety parts:** the fuse, the LiPo alarm and the balance charger.

## Parts to check before ordering

- **Your servos:** PIP Mini needs **16** positional 9 g servos (SG90 or MG90S size, 180° travel).  Continuous-rotation "360°" servos won't work as joints.  Metal-gear MG90S servos are better in the hips and knees.
- **Pins already fitted:** the GY-521 IMU must come with its header pins **soldered on**; many listings ship them loose.  Get a generic blue PCA9685 board, which comes with every header fitted, and not the Adafruit one, whose headers you solder yourself.
- **Your speaker:** the sound card takes a 2-pin **PH2.0** plug.  If your speaker has bare wires or another plug, join its wires to a PH2.0 pigtail lead with WAGOs (still no soldering).  The head has room for a round speaker up to 36 mm across and 12 mm deep; tell me its size if yours is bigger.
- **Your laser:** check its label.  Use it only if it is **Class 2 (under 1 mW)** or weaker, and check its voltage: PIP Mini feeds it from the 5 V servo supply through the MOSFET board.  It fits a printed clip for a 6 mm barrel.
- **Your LED strip:** check that it is an addressable 5 V strip (pads marked 5V, DIN, GND, with arrows): it gives every mood its own colour and needs only three wires.  A plain or 12 V strip needs different wiring.  See [WIRING](WIRING.md) section 3.
- **Your microphone:** the sound card has one built in.  A USB microphone plugs straight into the Pi; a bare analogue microphone module needs an ADC, so leave it out.
- **Battery:** the backpack takes a pack up to 72 × 40 × 12 mm.  Check the XT60 gender: the pigtail must be the opposite gender to the battery's plug.
- **Printer:** every part fits a 180 × 180 mm print bed; the biggest is the 118 mm battery door.  A print service would cost more than the whole build, so this assumes you have a 3D printer or can borrow one.
- **Tools:** small screwdrivers, a wire stripper, flush cutters and ideally a multimeter.  No soldering iron.
