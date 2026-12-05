# PIP: bill of materials

Every board and part PIP needs, where it goes, and how it connects **without soldering**.  Prices are typical single-unit US prices as of December 2026; *estimate* means a common generic part whose price varies by seller.  The same list is in [`BOM.csv`](BOM.csv) for spreadsheets (regenerate this page with `python make_bom.py`).  How it all plugs together: [`WIRING.md`](WIRING.md).

## Brain (all the AI runs here, on the robot)

| # | Part | Qty | Each | Line | Goes | Connects with |
|---|---|---|---|---|---|---|
| 1 | [Raspberry Pi 5 8 GB](https://hwbusters.com/news/raspberry-pi-5-16gb-price-jumps-to-385-and-the-extra-8gb-now-costs-more-than-a-whole-8gb-board/) | 1 | $175.00 | $175.00 | chest Pi bay | USB-C power from the 5 V buck; camera FFC; stacking header |
| 2 | Raspberry Pi Active Cooler | 1 | $5.00 *(estimate)* | $5.00 | on the Pi SoC under the HAT | push pins + fan plug |
| 3 | [Raspberry Pi AI HAT+ 2 (Hailo-10H; 40 TOPS INT4; 8 GB RAM)](https://www.raspberrypi.com/products/ai-hat-plus-2/) | 1 | $200.00 | $200.00 | on top of the Pi | PCIe FFC + 16 mm stacking header (both included) |
| 6 | microSD card 64 GB A2 | 1 | $12.00 *(estimate)* | $12.00 | Pi | slot |

**Subtotal: $392.00**

## Senses

| # | Part | Qty | Each | Line | Goes | Connects with |
|---|---|---|---|---|---|---|
| 4 | [Raspberry Pi AI Camera (Sony IMX500)](https://www.mouser.com/new/raspberry-pi/raspberry-pi-ai-camera/) | 1 | $70.00 | $70.00 | centre of the face behind the eye ring | camera FFC to the Pi |
| 5 | Camera cable 22-pin to 15-pin (standard-mini) 500 mm | 1 | $4.00 *(estimate)* | $4.00 | up the neck with a service loop | FFC latches |
| 7 | [Seeed ReSpeaker Lite USB 2-mic array (XMOS XU316)](https://www.robotshop.com/products/respeaker-lite-usb-2-mic-array-with-onboard-ai-audio-processing-algorithms) | 1 | $29.00 | $29.00 | under the hood | USB to the Pi; speaker on its JST 2-pin output |
| 8 | Hack Pack speaker (you already have it) | 1 | owned | — | under the top grille | ReSpeaker Lite JST speaker port (pigtail + WAGO 221 if the plug differs) |
| 9 | Hack Pack laser module (you already have it) | 1 | owned | — | face; 38 mm beside the camera | wires into the MOSFET driver terminal block |
| 10 | [Adafruit MOSFET Driver (product 5648)](https://www.digikey.com/en/products/detail/adafruit-industries-llc/5648/17282414) | 1 | $3.95 | $3.95 | head behind the face | JST PH 3-pin signal from a Pi GPIO; terminal blocks for power and laser |
| 11 | [SparkFun Ultrasonic Distance Sensor TCT40 Qwiic (SEN-24805)](https://www.sparkfun.com/sparkfun-ultrasonic-distance-sensor-tct40-qwiic.html) | 1 | $11.50 | $11.50 | chest front (cans poke through) | Qwiic I2C |
| 12 | [Adafruit BNO085 9-DoF IMU (product 4754)](https://www.adafruit.com/product/4754) | 1 | $24.95 | $24.95 | chest centre near the hips | STEMMA QT I2C |

**Subtotal: $143.40**

## Lights and face

| # | Part | Qty | Each | Line | Goes | Connects with |
|---|---|---|---|---|---|---|
| 13 | [Adafruit 0.96in 128x64 OLED STEMMA QT (product 326)](https://www.adafruit.com/products/326) | 1 | $17.50 | $17.50 | face; left of the eye | STEMMA QT I2C |
| 14 | [DFRobot WS2812-12 RGB LED ring 47 mm (DFR0888-12)](https://wiki.dfrobot.com/dfr0888-12/) | 1 | $6.90 | $6.90 | behind the yellow eye light-guide | PH2.0-3P cable (included) into the NeoDriver terminal block |
| 15 | [Adafruit NeoDriver I2C to NeoPixel (product 5766)](https://www.adafruit.com/products/5766) | 1 | $7.50 | $7.50 | head | STEMMA QT I2C; terminal block 5Vin / 5Vo / Sig |

**Subtotal: $31.90**

## Motion: 17 smart servos on 3 buses

| # | Part | Qty | Each | Line | Goes | Connects with |
|---|---|---|---|---|---|---|
| 18 | [Feetech STS3250 12 V 50 kg.cm bus servo (magnetic encoder)](https://openelab.io/products/feetech-sts3250-c001-ttl-servo) | 8 | $110.00 ($97-125 at resellers) | $880.00 | hip roll; hip pitch; knee; ankle (x2 legs) | daisy-chained 3-pin bus cables (included) |
| 19 | [Feetech STS3215 12 V 30 kg.cm bus servo](https://www.robotshop.com/products/feetech-12v-30kgcm-magnetic-encoding-servo-sts3215) | 4 | $25.00 ($17-31 at resellers) | $100.00 | hip yaw x2; neck pitch; head pitch | daisy-chained 3-pin bus cables |
| 20 | [Feetech STS3032 6 V 4.5 kg.cm micro bus servo](https://www.robotshop.com/products/feetech-6v-45-kg-serial-bus-servo) | 5 | $40.00 | $200.00 | head yaw; head roll; jaw; arm x2 | daisy-chained 3-pin bus cables |
| 21 | [Waveshare Bus Servo Adapter (A)](https://www.waveshare.com/product/robotics/bus-servo-adapter-a.htm) | 3 | $4.99 | $14.97 | chest (A and B: 12 V; C: 6 V) | USB-C to the Pi; screw terminal for servo power |

**Subtotal: $1,194.97**

## Power

| # | Part | Qty | Each | Line | Goes | Connects with |
|---|---|---|---|---|---|---|
| 24 | 3S LiPo 2200 mAh XT60 (max 105 x 34 x 24 mm) | 2 | $25.00 *(estimate)* | $50.00 | battery backpack under the grey door | XT60 |
| 25 | LiPo balance charger with adjustable end-of-charge voltage | 1 | $30.00 *(estimate)* | $30.00 | off the robot (charge PIP's pack to 4.00 V per cell = 12.0 V) |  |
| 26 | XT60 pigtail with inline power switch (or rocker switch with spade crimps) | 1 | $6.00 *(estimate)* | $6.00 | back of the chest (red rocker) | XT60 + spade crimps |
| 27 | Inline ATO blade fuse holder + 10 A fuse | 1 | $4.00 *(estimate)* | $4.00 | power bay | lever connector |
| 28 | WAGO 221-415 lever connector (5-way) | 3 | $1.00 *(estimate)* | $3.00 | power bay: 12 V + and - bus | lever clamps |
| 29 | [Adafruit INA228 85 V 20-bit power monitor (product 5832)](https://learn.adafruit.com/adafruit-ina228-i2c-power-monitor) | 1 | $14.95 | $14.95 | power bay | terminal block + STEMMA QT |
| 30 | 12 V to 5 V 5 A buck converter with USB-C output | 1 | $15.00 *(estimate)* | $15.00 | power bay | input wires into the WAGO; USB-C into the Pi |
| 31 | 6 V 3 A UBEC | 1 | $8.00 *(estimate)* | $8.00 | power bay | input wires into the WAGO; output into bus adapter C terminal |

**Subtotal: $130.95**

## Cables (all plug-in)

| # | Part | Qty | Each | Line | Goes | Connects with |
|---|---|---|---|---|---|---|
| 16 | STEMMA QT / Qwiic cables (100-300 mm) + 1 x Qwiic-to-female-socket | 7 | $1.00 *(estimate)* | $7.00 | I2C chain chest to head | plug-in |
| 17 | JST PH 3-pin to female-socket cable | 1 | $1.50 *(estimate)* | $1.50 | Pi GPIO to MOSFET driver | plug-in |
| 22 | Extra servo bus cables (assorted lengths) | 8 | $1.00 *(estimate)* | $8.00 | legs and neck | plug-in |
| 23 | USB-A to USB-C cables (3 short + 1 thin 50 cm) | 4 | $3.00 *(estimate)* | $12.00 | Pi to bus adapters A/B/C (short) and to the ReSpeaker Lite in the head (50 cm; up the neck) | plug-in |
| 32 | 18 AWG silicone wire red + black (2 m each) | 1 | $8.00 *(estimate)* | $8.00 | power bay | stripped ends into WAGO / screw terminals |
| 37 | Jumper wires 40-50 cm (female socket to bare end) | 4 | $0.50 *(estimate)* | $2.00 | Pi 5 V and GND pins to the NeoDriver and the MOSFET driver (up the neck) | push onto header pins; bare ends into screw terminals |

**Subtotal: $38.50**

## Printed parts and hardware

| # | Part | Qty | Each | Line | Goes | Connects with |
|---|---|---|---|---|---|---|
| 33 | PETG filament (shell; brackets; feet) about 600 g | 1 | $15.00 *(estimate)* | $15.00 | whole robot |  |
| 34 | TPU 95A filament (soles; jaw pads) about 60 g | 1 | $5.00 *(estimate)* | $5.00 | feet and jaw |  |
| 35 | Screw kit M2 / M2.5 / M3 (self-tapping for plastic + machine screws + nuts) | 1 | $12.00 *(estimate)* | $12.00 | whole robot | no heat-set inserts (they need a soldering iron) |
| 36 | 604ZZ bearings 4 x 12 x 4 mm (idlers for the neck joints) | 4 | $1.00 *(estimate)* | $4.00 | neck | press fit |

**Subtotal: $36.00**

## Totals

| Build | What changes | Approx. total |
|---|---|---|
| **Full PIP** (as designed) | everything above | **$1,967.72** |
| Budget legs | 8 × STS3215 12 V (about $25 each) instead of the STS3250s in the legs | $1,287.72 |
| Budget legs, AI HAT+ 2 later | start with the AI Camera and the Pi's CPU, add the HAT when you want local LLM/VLM | $1,087.72 |

What the budget legs cost you (from [`sim/sim_report.md`](../sim/sim_report.md)): standing, crouching and walking are still fine, but the STS3215 is 40 % slower, so hops get smaller (about 4 mm of foot clearance instead of 7 mm) and fast recoveries get harder.  The leg servos are the same size, so the model and the printed parts do not change.  You can start cheap and swap servos later.

## Parts to check before ordering

- **Hack Pack speaker:** PIP plays sound through the ReSpeaker Lite's 2-pin JST speaker output (Seeed's own speaker for it is 4 Ω).  If your speaker's plug doesn't fit, join its wires to a JST pigtail with a WAGO 221 lever connector: still no soldering.  The head has room for a round speaker up to 40 mm across and 16 mm deep under the top grille; tell me its size if yours is bigger.
- **Hack Pack laser:** check the label for the class and power.  PIP's depth trick only needs a dot the camera can see, so use a **Class 2 (< 1 mW)** module.  If yours is Class 3R (up to 5 mW), the firmware pulses it at a low duty cycle, but a < 1 mW module is the safer choice around people and pets.  It mounts in a 6–10 mm clip beside the camera.
- **Battery size:** the backpack bay fits a pack up to 105 × 34 × 24 mm (a slim 3S 2200 mAh).  Measure before buying; many 2200 mAh packs are fatter.
- **Charger:** the STS3250 leg servos are rated 6–12 V and a full 3S pack is 12.6 V, so PIP's pack is charged to **4.00 V per cell (12.0 V)**.  Pick a balance charger that lets you set the end-of-charge voltage.
- **No heat-set inserts:** they're installed with a soldering iron, so the design uses self-tapping screws into printed bosses and captive nuts instead.
- **Tools you need:** a 3D printer (or a print service), small screwdrivers and hex keys, a wire stripper, flush cutters, a LiPo balance charger, and ideally a multimeter.  No soldering iron.
