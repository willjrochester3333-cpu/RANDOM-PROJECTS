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

## 3. Sensors, laser and LEDs

All of these plug onto the Pi's 40-pin header or onto the PCA9685's two 6-pin end headers.  The
PCA9685's end headers are wired in parallel.  The one near the Pi feeds the board, and the other
passes I²C, 3.3 V and the 5 V servo supply on to other parts.  Each end header reads
**GND, OE, SCL, SDA, VCC, V+**.

| part | wire | goes to |
|---|---|---|
| **PCA9685** (I²C 0x40), first end header | VCC, SDA, SCL, GND, OE | Pi pins 1 (3.3 V), 3 (SDA), 5 (SCL), 9 (GND), 11 (GPIO 17: pull high to switch every servo off at once) |
| **MPU-6050 IMU** (I²C 0x68) | VCC, GND, SCL, SDA | the PCA9685's second end header: VCC, GND, SCL, SDA |
| **HC-SR04 ultrasonic** (3.3 V-tolerant) | VCC, Trig, Echo, GND | Pi pins 17 (3.3 V), 16 (GPIO 23), 18 (GPIO 24), 20 (GND) |
| **MOSFET board** (DFR0457), Gravity cable | D, +, − | Pi pin 22 (GPIO 25), the PCA9685 first header's V+ (5 V), Pi pin 25 (GND).  Its plug is a female 3-pin housing: push male–female jumpers into it. |
| MOSFET board, **VIN** screw terminal | +, − | cut-and-stripped jumpers from the PCA9685 second header's V+ (5 V) and Pi pin 30 (GND) |
| MOSFET board, **VOUT** screw terminal | +, − | your laser's red and black wires |
| **WS2812 LEDs** (if yours are) | 5 V, DIN, GND | 5 V shared with the MOSFET's VIN through one more WAGO (**W5**), Pi pin 19 (GPIO 10, SPI MOSI), Pi pin 34 (GND) |
| **plain LEDs** (if yours are) | each LED: anode, cathode | Pi pins 32, 33, 12 and 35 (GPIO 12, 13, 18, 19) → a jumper → a 330 Ω resistor → a jumper → the anode.  Join the cathodes in two WAGOs (**W6**, **W7**) with jumpers to Pi pins 34 and 39 (GND). |

The laser is off unless GPIO 25 is high.  The software turns it on for one camera frame at a time
(see [`DESIGN.md`](DESIGN.md), section 6).

### Pi header pin map

| pin | use | pin | use |
|---|---|---|---|
| 1 | 3.3 V → PCA9685 VCC | 2 | **5 V in** from W3 |
| 3 | GPIO 2 SDA → PCA9685 | 4 | **5 V in** from W3 |
| 5 | GPIO 3 SCL → PCA9685 | 6 | **GND** from W4 |
| 9 | GND → PCA9685 | 12 | GPIO 18: plain LED 3 |
| 11 | GPIO 17 → PCA9685 OE | 14 | **GND** from W4 |
| 17 | 3.3 V → HC-SR04 | 16 | GPIO 23 → HC-SR04 Trig |
| 19 | GPIO 10: WS2812 data | 18 | GPIO 24 ← HC-SR04 Echo |
| 25 | GND → MOSFET Gravity − | 20 | GND → HC-SR04 |
| 33 | GPIO 13: plain LED 2 | 22 | GPIO 25 → MOSFET D (laser) |
| 35 | GPIO 19: plain LED 4 | 30 | GND → MOSFET VIN − |
| 39 | GND: plain LEDs | 32 | GPIO 12: plain LED 1 |
| | | 34 | GND: LEDs |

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
