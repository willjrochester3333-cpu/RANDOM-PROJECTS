# PIP Mini: wiring guide (no soldering)

Every electrical joint in PIP Mini is one of four things:
- **a plug**;
- **a screw terminal**;
- **a WAGO 221 lever connector**;
- **a female jumper pushed onto a header pin**.

The boards in the [BOM](BOM.md) come with their pins and terminals already fitted.  You need
small screwdrivers, a wire stripper and flush cutters.  A multimeter is worth borrowing for the
first power-up.  No soldering iron.

Two tricks do all the work:
- **Cut-and-strip a jumper.**  Where a wire has to go into a WAGO or a screw terminal, cut a
  female–female jumper in half and strip 11 mm off the cut end.  For a WAGO, fold the bare
  strands back on themselves so the end is twice as thick, then close the lever.  Jumper wire
  is thin (about 26 AWG), and the fold makes it grip properly.
- **Extend a jumper.**  Push the male end of a male–female jumper into a female end.

> **Before the first power-up**
> 1. Set **both UBECs to 5 V** with their jumpers.  Power each one from the battery on its own
>    and check its output with a multimeter **before** it goes near the Pi or the servo board.
> 2. Charge the LiPo **outside** the robot, on the USB balance charger.
> 3. Plug the 7.5 A fuse in last, and pull the battery plug whenever PIP Mini isn't running.

## 1. Power

```mermaid
flowchart LR
    BAT["2S LiPo 1000 mAh<br/>7.4 V, in the backpack"] -->|XT60| PIG["XT60 pigtail"]
    BAT -.->|balance plug| ALM["LiPo alarm<br/>(back window)"]
    PIG -->|red| W0["WAGO W0"] --> FUSE["7.5 A blade fuse<br/>(inline holder)"]
    FUSE --> W1["WAGO W1<br/>+7.4 V"]
    PIG -->|black| W2["WAGO W2<br/>GND"]
    W1 --> UA["UBEC A, 5 V 3 A"]
    W1 --> UB["UBEC B, 5 V 3 A"]
    W2 --> UA
    W2 --> UB
    UA -->|"+5 V"| W3["WAGO W3"]
    UA -->|GND| W4["WAGO W4"]
    W3 -->|"pins 2 + 4"| PI["Raspberry Pi 5"]
    W4 -->|"pins 6 + 14"| PI
    UB -->|"screw terminal V+ / GND"| PCA["PCA9685<br/>servo rail"]
    PCA --> SERVOS["16 × 9 g servos"]
    PCA -->|"spare V+ pin"| MOS["MOSFET board VIN"]
    MOS -->|VOUT| LAS["your laser"]
```

1. **Battery.** The 2S pack sits in the backpack.  Its XT60 plug meets the XT60 pigtail at the
   bottom of the backpack, and its balance plug goes to the LiPo alarm, whose display shows
   through the back window.
2. **Fuse.** Join the pigtail's red wire to one lead of the inline fuse holder in a WAGO
   (**W0**).  The fuse holder's other lead goes into **W1**.  The fuse protects against a short
   circuit: a 1000 mAh 30C pack can deliver 30 A.
3. **Battery splits.** **W1** (+): fuse lead, UBEC A red input, UBEC B red input.  **W2** (GND):
   pigtail black, UBEC A black input, UBEC B black input.  Both sit on the chest floor.
4. **Pi supply.** Cut the servo plug off UBEC A's output lead and strip the two wires.  **W3**
   (+5 V): UBEC A red output plus two cut-and-stripped jumpers to Pi pins **2** and **4**.
   **W4** (GND): UBEC A black output plus two jumpers to Pi pins **6** and **14**.  W3 and W4 sit
   on the left chest wall beside the Pi's header.  Two pins each way share the current.
5. **Servo supply.** Cut the plug off UBEC B's output lead and screw its red and black wires into
   the PCA9685's **V+** and **GND** screw terminal.  Every servo plug on the board then gets 5 V.
6. All grounds end up joined (the UBECs share the battery's ground, and the PCA9685 joins its
   logic ground to its servo ground), which the signals need.

**Powering the Pi through its header:** this skips the USB-C power negotiation, so the Pi warns
about the power supply at boot and limits its USB ports to 600 mA in total.  That's plenty for the
sound card.  The 5 V header pins have no reverse-polarity protection: check W3 is +5 V and W4 is
ground with the multimeter before you push the jumpers onto the Pi.

### Power budget

| load | typical | peak |
|---|---|---|
| Pi 5, camera, sound card (UBEC A) | 1.2–1.8 A at 5 V | about 3 A |
| 16 servos (UBEC B) | 0.3 A standing, 1–2 A walking | 3–5 A when many move at once |
| laser and 4 LEDs | under 0.1 A | |

Each UBEC gives 3 A continuously and 5 A for a few seconds.  If the servos stall together for
longer, UBEC B's voltage sags; because the Pi has its own UBEC, it keeps running.

The pack holds 7.4 Wh.  Expect **about 20 minutes of walking** or **about 40 minutes of sitting,
looking and talking** per charge (estimates from the loads above).  Most LiPo alarms let you set
the warning voltage: 3.5 V per cell leaves a safe margin.  Stop when it beeps, because a LiPo run
flat is ruined.

## 2. Servos

The servo plugs go straight onto the PCA9685's 16 three-pin headers: **brown (or black) to GND**
at the board's edge, red in the middle, orange (or yellow) signal on the inside row.

| channel | joint | channel | joint |
|---|---|---|---|
| 0 | left hip yaw | 8 | right knee |
| 1 | left hip roll | 9 | right ankle |
| 2 | left hip pitch | 10 | neck pitch |
| 3 | left knee | 11 | head pitch |
| 4 | left ankle | 12 | head yaw (turn) |
| 5 | right hip yaw | 13 | jaw |
| 6 | right hip roll | 14 | left arm |
| 7 | right hip pitch | 15 | right arm |

**Fit the horns with the servos centred.** A 9 g servo turns 180°, and some joints need more
of that range on one side.  Drive every servo to its centre (a 1.5 ms pulse) and fit its horn so
the joint sits at the angle below.  The simulation and the 3D viewer use these same windows.

| joint | angle at servo centre | usable range (servo travel, then parts touching) |
|---|---|---|
| hip yaw, hip roll, head yaw | 0° (rest pose) | ±90°; the shell limits yaw to about ±25° and roll to ±20° |
| hip pitch | −10° (leg back) | −100° to +80°; folds stop at −95° |
| knee | −40° | −130° to +50°; with the hip past −70° the knee stops at −40° |
| ankle | +20° | −70° to +110° |
| neck pitch | +50° (leaning forward) | −40° to +140° |
| head pitch | +40° | −50° to +130°; neck plus head stops at 150° |
| jaw | 0° (closed) | opens to 25° |
| arms | +60° (half raised) | −30° to +150° |

Servo leads on 9 g servos are about 25 cm long.  That reaches from the feet and from the head to
the board in the chest, but only just from the jaw.  Lengthen any short lead with three
male–female jumpers or a servo extension lead.

## 3. Sensors, laser, LEDs and screen

All of these plug onto the Pi's 40-pin header or onto the PCA9685's two 6-pin end headers.  The
PCA9685's end headers are wired in parallel.  The one near the Pi feeds the board, and the other
passes I²C, 3.3 V and the 5 V servo supply on to other parts.  Each end header reads
**GND, OE, SCL, SDA, VCC, V+**.

| part | wire | goes to |
|---|---|---|
| **PCA9685** (I²C 0x40), first end header | VCC, SDA, SCL, GND, OE | Pi pins 1 (3.3 V), 3 (SDA), 5 (SCL), 9 (GND), 11 (GPIO 17: pull high to switch every servo off at once) |
| **MPU-6050 IMU** (I²C 0x68) | VCC, GND, SCL, SDA | the PCA9685's second end header: VCC, GND, SCL, SDA |
| **HC-SR04 ultrasonic** (3.3 V-tolerant) | VCC, Trig, Echo, GND | Pi pins 17 (3.3 V), 16 (GPIO 23), 18 (GPIO 24), 20 (GND).  With the screen fitted, its VCC and GND go through WAGOs **W8** and **W9** instead (below). |
| **MOSFET board** (DFR0457), Gravity cable | D, +, − | Pi pin 22 (GPIO 25), the PCA9685 first header's V+ (5 V), Pi pin 25 (GND).  Its plug is a female 3-pin housing: push male–female jumpers into it. |
| MOSFET board, **VIN** screw terminal | +, − | cut-and-stripped jumpers from the PCA9685 second header's V+ (5 V) and Pi pin 30 (GND) |
| MOSFET board, **VOUT** screw terminal | +, − | your laser's red and black wires |
| **LEDs** | 3 wires (WS2812) or 2 per LED (plain) | see *The LEDs* below |
| **small screen** (optional) | GND, VCC, SCL, SDA | see *The small screen* below |

The laser is off unless GPIO 25 is high.  The software turns it on for one camera frame at a time
(see [`DESIGN.md`](DESIGN.md), section 6).

### The LEDs

The four LEDs sit in the printed holder behind the eye ring, in the head.  Their wires run down
the neck with the harness (section 4) to the Pi in the chest.  If a 20 cm jumper doesn't reach,
extend it with a male–female jumper.  Wire them one of two ways, depending on what yours are.

**WS2812 (NeoPixel) LEDs** show any colour, so every mood gets its own.

| LED wire | goes to |
|---|---|
| 5 V | WAGO **W5**, with a cut-and-stripped jumper from the PCA9685 second header's V+ and the MOSFET board's VIN +, so the LEDs share the 5 V servo supply |
| DIN (data in) | Pi pin 19 (GPIO 10, SPI MOSI) |
| GND | Pi pin 34 |

- A strip or ring of four has one set of three wires.  Four separate LED boards are chained:
  each board's DOUT goes to the next board's DIN, and 5 V and GND go board to board, so only the
  first board is wired to the chest.  Use boards with pins or a ready-made plug: bare solder
  pads would need soldering.  The arrows on the LEDs point away from the Pi.
- The Pi sends 3.3 V data, a little below what WS2812s on 5 V are specified to need.  Four LEDs
  on short wires usually work anyway.  If the colours flicker or the first LED misbehaves, put a
  **1N4001 diode** in the LEDs' 5 V wire: its plain leg into W5, its striped leg into the LEDs'
  5 V jumper.  The diode drops their supply to about 4.3 V, where 3.3 V data is in spec.
- Software: switch SPI on (`dtparam=spi=on` in `/boot/firmware/config.txt`) and use Adafruit's
  `neopixel_spi` library or `Pi5Neo`.  The older `rpi_ws281x` library doesn't work on a Pi 5.
  SPI also claims pins 21, 23, 24 and 26 (GPIO 9, 11, 8 and 7), so leave those free.

**Plain single-colour LEDs** glow in one colour, brighter or dimmer.

| LED | anode (long leg) via its resistor to | cathode (short leg, flat side) to |
|---|---|---|
| 1 | Pi pin 32 (GPIO 12) | WAGO **W6**, with a jumper to Pi pin 34 (GND) |
| 2 | Pi pin 33 (GPIO 13) | W6 |
| 3 | Pi pin 12 (GPIO 18) | WAGO **W7**, with a jumper to Pi pin 39 (GND) |
| 4 | Pi pin 35 (GPIO 19) | W7 |

- Each anode goes Pi pin → jumper → resistor → jumper → anode.  The resistor's legs push into
  the jumpers' female ends.
- **Resistor:** 330 Ω for red, orange or yellow LEDs (about 4 mA each).  Use **100 Ω** for
  green, blue or white ones: they need about 3 V of the Pi's 3.3 V, so 330 Ω leaves them very dim.
- All four pins can do PWM, so gpiozero's `PWMLED` can fade them for the moods.

### The small screen (optional)

PIP Mini dropped the big PIP's face screen to save room, and **the screen isn't in the 3D model
yet**.  Use a **0.91-inch 128 × 32 I²C OLED** (SSD1306 chip, a 38 × 12 mm board with its four
pins already fitted).  It is the one size that looks likely to fit: behind a slot in the chest
front, just below the ultrasonic eyes, with its jumpers running back past the right hip-yaw
servo.  That's only a rough box check so far.  A 0.96-inch 128 × 64 board wires the same way,
but its pins would hit the ultrasonic sensor's or the IMU's wires there.

The screen gets an I²C bus of its own, the Pi 5's bus 2 on GPIO 4 and 5.  The servo board and the
IMU keep bus 1 to themselves: sending a full screen frame at 400 kHz takes about 12 ms (25 ms
on a 128 × 64 screen), most of a 20 ms tick of the 50 Hz motion loop.  Every 3.3 V and GND pin
on the header is already in use, so the screen shares the ultrasonic sensor's through two more
WAGOs.

| screen pin | goes to |
|---|---|
| VCC | WAGO **W8** (3.3 V), with jumpers from Pi pin 17 and to the HC-SR04's VCC |
| GND | WAGO **W9** (GND), with jumpers from Pi pin 20 and to the HC-SR04's GND |
| SDA | Pi pin 7 (GPIO 4) |
| SCL | Pi pin 29 (GPIO 5) |

- **Use 3.3 V, never 5 V.**  Many of these boards pull SDA and SCL up to their VCC, and 5 V on
  those pins can damage the Pi.
- The pin order differs between boards (some start with VCC, some with GND): go by the labels.
- Switch the bus on in `/boot/firmware/config.txt`, then reboot:

  ```
  dtoverlay=i2c2-pi5,baudrate=400000
  ```

- Check it with `i2cdetect -y 2`: the screen shows up at **3c** (sometimes 3d).
- Software: the `luma.oled` library draws text and faces, for example
  `ssd1306(i2c(port=2, address=0x3C), width=128, height=32)`.

### Pi header pin map

| pin | use | pin | use |
|---|---|---|---|
| 1 | 3.3 V → PCA9685 VCC | 2 | **5 V in** from W3 |
| 3 | GPIO 2 SDA → PCA9685 | 4 | **5 V in** from W3 |
| 5 | GPIO 3 SCL → PCA9685 | 6 | **GND** from W4 |
| 7 | GPIO 4 SDA2 → screen | 8 | |
| 9 | GND → PCA9685 | 10 | |
| 11 | GPIO 17 → PCA9685 OE | 12 | GPIO 18: plain LED 3 |
| 13 | | 14 | **GND** from W4 |
| 15 | | 16 | GPIO 23 → HC-SR04 Trig |
| 17 | 3.3 V → HC-SR04 (and screen, via W8) | 18 | GPIO 24 ← HC-SR04 Echo |
| 19 | GPIO 10: WS2812 data | 20 | GND → HC-SR04 (and screen, via W9) |
| 21 | leave free (SPI) | 22 | GPIO 25 → MOSFET D (laser) |
| 23 | leave free (SPI) | 24 | leave free (SPI) |
| 25 | GND → MOSFET Gravity − | 26 | leave free (SPI) |
| 27 | leave free (HAT ID) | 28 | leave free (HAT ID) |
| 29 | GPIO 5 SCL2 → screen | 30 | GND → MOSFET VIN − |
| 31 | | 32 | GPIO 12: plain LED 1 |
| 33 | GPIO 13: plain LED 2 | 34 | GND: LEDs |
| 35 | GPIO 19: plain LED 4 | 36 | |
| 37 | | 38 | |
| 39 | GND: plain LEDs | 40 | |

Pins 21, 23, 24 and 26 matter only with WS2812 LEDs (SPI on); with plain LEDs they are spare.

## 4. Camera, sound and the neck harness

- **Camera:** the 300 mm Pi 5 camera cable goes from the Pi's camera connector (CAM/DISP 0) up
  through the neck to the OV5647 board behind the eye.  Lift each connector's latch, push the
  ribbon in square (contacts facing the right way: check the Pi 5 camera guide), and press the
  latch down.  Leave a loose S-bend in the neck so nodding doesn't pull on it.
- **Sound:** the 30 cm USB extension's right-angled plug goes into one of the Pi's USB 2 ports.
  The cable runs up the neck to the USB sound card in the head.  Your speaker plugs into the
  card's PH2.0 socket; the card's own microphone listens through the slot in the face.
- **Neck harness:** the camera ribbon, the USB cable, the laser's two wires, the LED wires and
  the head-yaw and jaw servo leads all pass through the neck.  Tie them loosely to the back of
  the neck bracket with a couple of cable ties, leaving slack for the full nod (neck plus head
  up to 150°) and the head turn (±80°).

## 5. Safety checklist

- Check every UBEC output with a multimeter before connecting it, and check that the Pi's 5 V
  pins see +5 V and not the battery's 7.4 V.
- Never charge the LiPo inside the robot or unattended.  Stop when the alarm beeps.  Store it
  half charged, and don't use a puffy or damaged pack.
- Keep the fuse in.  Pull the battery plug whenever PIP Mini isn't running: there is no power
  switch.
- Laser: Class 2 or below only.  Never point it at eyes, and keep it off whenever the camera sees
  a person or a pet (a rule for PIP Mini's software; see DESIGN section 6).
- Keep fingers out of the legs while it moves; 9 g servos are weak but the joints still pinch.
