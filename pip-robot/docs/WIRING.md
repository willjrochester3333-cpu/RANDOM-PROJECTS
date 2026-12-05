# PIP: wiring guide (no soldering)

Every electrical joint in PIP is one of four things: **a plug**, **a screw terminal**, **a WAGO
221 lever connector**, or **a female header socket pushed onto a Pi pin**.  The boards in the
[BOM](BOM.md) were picked because they ship with their connectors already fitted.  You need a
wire stripper, a small screwdriver and flush cutters, and no soldering iron.

> **Before the first power-up:** charge the 3S LiPo to **4.00 V per cell (12.0 V)**, not the
> usual 4.20 V.  The STS3250 leg servos are rated 6–12 V and a fully charged 3S pack is 12.6 V.
> Most balance chargers let you set the end-of-charge voltage; you lose about 10 % of the
> pack's capacity and stay inside the servo rating.

## 1. Power

```mermaid
flowchart LR
    BAT["3S LiPo 2200 mAh<br/>charged to 12.0 V"] -->|XT60| SW["XT60 pigtail with switch<br/>(red rocker, back)"]
    SW --> FUSE["10 A blade fuse"]
    FUSE --> INA["INA228 monitor<br/>VIN+ → VIN−"]
    INA --> PLUS["WAGO 221-415<br/>+12 V bus"]
    BAT -.->|black lead| GND["WAGO 221-415<br/>GND bus"]
    PLUS --> A["Bus adapter A<br/>12 V servos"]
    PLUS --> B["Bus adapter B<br/>12 V servos"]
    PLUS --> UBEC["6 V 3 A UBEC"]
    PLUS --> BUCK["5 V 5 A buck<br/>USB-C out"]
    UBEC --> C["Bus adapter C<br/>6 V micro servos"]
    BUCK -->|USB-C| PI["Raspberry Pi 5<br/>+ AI HAT+ 2"]
    PI -->|"header pin 2, 5 V"| LED["NeoDriver 5Vin<br/>→ 12-LED eye ring"]
    PI -->|"header pin 4, 5 V"| LAS["MOSFET driver<br/>→ Hack Pack laser"]
```

Each `-->` into a WAGO is a stripped wire end (11 mm) under a lever.  Every regulator and
adapter also returns its ground to the **GND bus** (left out of the diagram to keep it readable).

| From | To | How it connects |
|---|---|---|
| Battery | XT60 pigtail with inline switch | XT60 plug |
| Pigtail + lead | Fuse holder | the pigtail's bare + lead and one fuse-holder lead share the spare WAGO 221-415 |
| Fuse holder | INA228 VIN+ | screw terminal (the INA228 measures on the high side) |
| INA228 VIN− | +12 V bus | stripped wire into the WAGO |
| Pigtail − lead | GND bus | stripped wire into the WAGO |
| +12 V / GND bus | Bus adapters A and B | 18 AWG pairs into each adapter's screw terminal |
| +12 V / GND bus | 6 V UBEC input | the UBEC's bare input leads into the WAGOs |
| 6 V UBEC output | Bus adapter C | cut off the UBEC's servo plug, strip red (+) and black (−) into the screw terminal |
| +12 V / GND bus | 5 V buck input | bare input leads into the WAGOs |
| 5 V buck | Pi 5 | USB-C plug |

**Never power a servo from the Pi.**  All servo current goes from the battery bus straight into
the adapters' screw terminals; the USB cable only carries data.

### Power budget

| Load | Typical | Peak | Notes |
|---|---|---|---|
| Pi 5 + AI HAT+ 2 + AI Camera + ReSpeaker | 8–12 W | about 25 W | through the 5 V 5 A buck |
| Eye ring (12 RGB LEDs) | under 1 W | 3.6 W at full white | firmware caps brightness at 30 % |
| Laser | under 0.1 W | — | pulsed |
| 12 V servos (8 × STS3250, 4 × STS3215) | 5–20 W walking | short bursts above 100 W | one STS3250 draws up to 4.2 A at stall |
| 6 V micro servos (5 × STS3032) | about 2 W | about 15 W | limited by the 3 A UBEC |

The pack holds about 24 Wh (about 21 Wh when charged to 4.00 V per cell), which gives **about 40
minutes** of mixed walking and talking, and more when PIP is sitting and chatting.  The INA228
reads the pack voltage and current over I²C:

- **10.5 V (3.5 V per cell):** PIP says it is tired and asks for a fresh battery.
- **9.9 V:** PIP sits down, relaxes its servos and shuts the Pi down cleanly.

About the 10 A fuse: walking draws a few amps.  A hop pulls more than 10 A for about a tenth of
a second, but a blade fuse needs roughly twice its rating for a good fraction of a second before
it blows.  If you are doing a lot of hopping and it ever blows, go to 15 A.  Also, the firmware
relaxes the servos if the INA228 reads more than 8 A for over a second (a stall or a jam).

**Pi 5 on a non-PD supply.**  A simple 5 V buck can't tell the Pi it can supply 5 A, so the Pi
limits its USB ports to 600 mA and shows a warning.  Use a buck that speaks USB-PD at 5 V 5 A,
or tell the Pi the supply is fine.  Add this line to `/boot/firmware/config.txt`:

```
usb_max_current_enable=1
```

Or set `PSU_MAX_CURRENT=5000` with:

```bash
sudo rpi-eeprom-config --edit
```

## 2. Servo buses

Three Waveshare Bus Servo Adapters (A), one per bus, each on its own USB port.  Servos
daisy-chain: every servo has two bus sockets, so the cable goes adapter → servo → servo → ….
Feetech STS servos talk at 1 Mbit/s.

| Bus | Power | Servos (ID) | Cable route |
|---|---|---|---|
| **A** (12 V) | +12 V bus | left hip yaw (10), hip roll (11), hip pitch (12), knee (13), ankle (14); neck pitch (30), head pitch (31) | chest → left leg; second branch chest → neck base → up the neck |
| **B** (12 V) | +12 V bus | right hip yaw (20), hip roll (21), hip pitch (22), knee (23), ankle (24) | chest → right leg |
| **C** (6 V) | 6 V UBEC | left arm (40), right arm (41); head yaw (32), head roll (33), jaw (34) | chest → arms → up the neck → head |

Every servo ships as ID 1, so set the IDs **before** assembly.  Connect one servo at a time to
an adapter and write its ID with Feetech's FD software or the `feetech-servo-sdk` Python package
(`import scservo_sdk`).  Write the ID on a piece of tape on the servo too.

Using three buses keeps each cable chain short and lets the 50 Hz control loop read and write
each leg in parallel.  Name the adapters by their USB port with a udev rule, so the left leg is
always `/dev/pip_bus_a` whatever order Linux finds them in:

```
# /etc/udev/rules.d/99-pip.rules   (find each ID_PATH with: udevadm info /dev/ttyACM0 | grep ID_PATH=)
SUBSYSTEM=="tty", ENV{ID_PATH}=="<path of the port adapter A is plugged into>", SYMLINK+="pip_bus_a"
SUBSYSTEM=="tty", ENV{ID_PATH}=="<path of the port adapter B is plugged into>", SYMLINK+="pip_bus_b"
SUBSYSTEM=="tty", ENV{ID_PATH}=="<path of the port adapter C is plugged into>", SYMLINK+="pip_bus_c"
```

## 3. I²C sensor chain (STEMMA QT / Qwiic)

One 4-wire chain carries 3.3 V, ground and I²C to five boards.  Every board has two QT sockets,
so the chain is plug → board → plug → board.

```mermaid
flowchart LR
    PI["Pi header<br/>pins 1, 3, 5, 6"] -->|"Qwiic to<br/>female sockets"| INA["INA228<br/>0x40<br/>power bay"]
    INA --> IMU["BNO085 IMU<br/>0x4A<br/>tray, centre"]
    IMU --> US["TCT40 ultrasonic<br/>0x2F<br/>chest front"]
    US -->|"long cable<br/>up the neck"| NEO["NeoDriver<br/>0x60<br/>head"]
    NEO --> OLED["0.96 in OLED<br/>0x3D<br/>face"]
```

Check that every address answers with `i2cdetect -y 1`.  The OLED may show up at 0x3C instead of
0x3D, depending on its version.  Set the bus to 400 kHz in `/boot/firmware/config.txt`:

```
dtparam=i2c_arm=on
dtparam=i2c_arm_baudrate=400000
```

The balance loop reads the IMU 50 times a second, and a full OLED frame (1 KB) takes about 23 ms
at 400 kHz.  So the face is redrawn one 128-byte page (about 3 ms) at a time, between IMU reads,
and the loop never waits.

## 4. Pi header pin map

Everything on the header is a female socket pushed onto a pin.  The AI HAT+ 2's stacking header
passes all 40 pins through, so you plug in on top of the HAT.

| Pin | Signal | Goes to |
|---|---|---|
| 1 | 3.3 V | Qwiic chain, red |
| 2 | 5 V | NeoDriver **5Vin** (eye-ring power), jumper wire up the neck |
| 3 | GPIO 2, SDA | Qwiic chain, blue |
| 4 | 5 V | MOSFET driver power in (laser supply), jumper wire up the neck |
| 5 | GPIO 3, SCL | Qwiic chain, yellow |
| 6 | GND | Qwiic chain, black |
| 9 | GND | NeoDriver ground |
| 12 | GPIO 18 | MOSFET driver signal (JST PH 3-pin cable) |
| 14 | GND | MOSFET driver power ground |
| 20 | GND | MOSFET driver JST PH ground |

The MOSFET driver's JST PH cable also has a red (V+) wire.  Check the board's guide before
connecting it; if it is needed, it goes to 3.3 V on pin 17.  Leave it unplugged otherwise (the
socket is insulated).

## 5. USB and camera

| Pi port | Device | Cable |
|---|---|---|
| USB 3 (blue), top | Bus adapter A | short USB-A to USB-C |
| USB 3 (blue), bottom | Bus adapter B | short USB-A to USB-C |
| USB 2, top | Bus adapter C | short USB-A to USB-C |
| USB 2, bottom | ReSpeaker Lite (in the head) | thin, flexible USB-A to USB-C, about 50 cm, up the neck |
| CAM/DISP 0 | Raspberry Pi AI Camera | 22-pin to 15-pin FFC, 500 mm, up the neck with a service loop |
| PCIe | AI HAT+ 2 | its own FFC (included) |

## 6. Head

- **Eye ring:** the DFRobot 12-LED ring's PH2.0 3-pin cable goes into the NeoDriver's terminal
  block: ring 5 V to **5Vo**, ground to ground, data in to **Sig**.  Cut the far plug off the
  included cable and strip the ends, or use a PH2.0 3-pin to bare-wire cable.  The pixel power
  comes into **5Vin** from Pi pin 2.
- **Laser:** the Hack Pack laser's two wires go into the MOSFET driver's output terminal block (+
  to +, − to the switched −).  The driver's power terminal takes 5 V from Pi pin 4 and ground
  from pin 14.  GPIO 18 switches the laser on for one camera frame and off for the next.  The
  difference between the two frames is just the dot, which makes it easy to find even in
  daylight.
- **Speaker:** the Hack Pack speaker plugs into the ReSpeaker Lite's 2-pin JST speaker socket.
  If the plugs don't match, join the wires with a WAGO 221 and a JST pigtail.
- **Face OLED** is last on the Qwiic chain, behind the face plate.

### Neck harness

Six cables climb the neck, in a braided sleeve with a service loop at each pitch joint:

1. the camera FFC (flat; fold it, never crease it);
2. the ReSpeaker USB cable;
3. the Qwiic cable from the ultrasonic to the NeoDriver;
4. servo bus A (neck pitch → head pitch);
5. servo bus C (→ head yaw → head roll → jaw);
6. the four thin jumpers: two 5 V / GND pairs (pins 2 + 9 and 4 + 14) plus the laser signal cable.

Route it before closing the shells.  Then run the neck through its full range of motion (nod
forward 155°, look up, turn and tilt) by hand with the servos unpowered, and watch for snags.

## 7. Safety checklist

- [ ] Pack charged to 4.00 V per cell (12.0 V), measured with a multimeter or the charger.
- [ ] Fuse fitted, polarity checked at every WAGO and screw terminal before the switch goes on.
- [ ] Every stripped end fully inside its lever or terminal, with no bare copper showing.
- [ ] Servo IDs set and labelled; one bus at a time answers a ping before the legs are joined up.
- [ ] Laser: Class 2 (under 1 mW) module.  The firmware pulses it and blanks it whenever the AI
      Camera sees a person or a pet.  Never look into the beam.
- [ ] LiPo charged on a fire-safe surface or in a LiPo bag, never unattended, and stored at
      about 3.8 V per cell.
