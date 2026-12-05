# PIP: design document

![PIP](../renders/pip_hero.png)

PIP is a small two-legged companion robot that walks, hops, listens, talks, sees in depth and
shows its moods.  **All of its AI runs on the robot**, and **nothing in it is soldered**.

PIP is a fan design inspired by Pollen Robotics' open-source
[Microduck](https://pollen-robotics.com/microduck/).  It is not affiliated with Pollen
Robotics.  Keep it non-commercial and don't use Pollen branding; see
[`NOTICE.md`](../NOTICE.md) for the license and credits.

## 1. What you asked for, and where it is

| Request | PIP's answer |
|---|---|
| Looks almost exactly like Microduck | Microduck's silhouette (domed hood, flat bill, tall chest, bird-style legs, orange feet), scaled 1.4× so off-the-shelf parts fit |
| Two small arms | 1-DOF arms, one STS3032 micro servo each: wave, point, help with balance and with getting up |
| Taller chest for electronics | 40 mm taller than the scaled Microduck chest: Raspberry Pi 5 + AI HAT+ 2, power bay, three servo adapters, IMU, plus a spare bay |
| Regular servos instead of custom motors | Feetech STS serial-bus servos: 8 × STS3250 (legs), 4 × STS3215 (hip yaw, neck), 5 × STS3032 (head, jaw, arms) |
| Face fits a Raspberry Pi AI Camera and the Hack Pack laser for depth | camera in the centre of the face; laser 38 mm to its side for triangulation; status OLED on the other side; 12 RGB LEDs light a ring round the lens |
| Microphone | Seeed ReSpeaker Lite, a 2-mic array with its own audio DSP, under the hood |
| The Hack Pack speaker | in the hood under the top grille, driven by the ReSpeaker Lite's amplifier |
| Ultrasonic sensor | SparkFun TCT40 Qwiic in the chest front: the two cans are PIP's "nostrils" |
| LED lights | eye ring (mood colours) and the OLED (faces, status, distance read-out) |
| Everything runs locally, quite smart | Pi 5 8 GB + AI HAT+ 2 (Hailo-10H, 40 TOPS, 8 GB of its own RAM) for a local LLM/VLM; the AI Camera runs object detection on the sensor itself |
| Walk, jump, somersault | walks (gait learned in simulation); hops (small, see §7); forward roll is a goal still to be proven; aerial flips are impossible with these servos |
| Small, compact, cute | 42 cm tall, 2.2 kg (Microduck is about 27 cm); see §8 for why it grew |
| No soldering anywhere | every joint is a plug, a screw terminal, a WAGO lever or a header socket: [`WIRING.md`](WIRING.md) |
| "…can you also make room for" (cut off) | a **50 × 34 × 16 mm spare bay** at the top of the chest, waiting for your answer |

## 2. Key numbers

| | |
|---|---|
| Height | 420 mm overall; camera at 384 mm; shoulders 238 mm; hip axis 137 mm |
| Footprint | 201 × 174 mm standing |
| Mass | 2.21 kg (servos 0.92 kg, electronics and battery 0.57 kg, printed parts 0.66 kg, other hardware 0.07 kg) |
| Degrees of freedom | 17 |
| Battery | 3S LiPo 2200 mAh, charged to 12.0 V; about 40 min of mixed use, swappable |
| Compute | Pi 5 8 GB (4 × Cortex-A76) + Hailo-10H (40 TOPS INT4) + IMX500 on the camera |
| Parts cost | about $1,968, or $1,288 with cheaper leg servos ([BOM](BOM.md)) |

![general arrangement](../renders/pip_design_sheet.png)

## 3. Mechanics

### Joints

| Joint | Servo | Qty | What it does |
|---|---|---|---|
| hip yaw | STS3215 12 V, 30 kg·cm | 2 | turn each leg (steering) |
| hip roll | STS3250 12 V, 50 kg·cm | 2 | shift weight side to side |
| hip pitch | STS3250 | 2 | swing the thigh |
| knee | STS3250 | 2 | bird-style knee: it sits behind the hip and bends backwards |
| ankle | STS3250 | 2 | keep the foot flat, push off |
| neck pitch | STS3215 | 1 | lean the whole neck (base of the neck, inside the chest "nose") |
| head pitch | STS3215 | 1 | nod (top of the neck) |
| head yaw | STS3032 6 V, 4.5 kg·cm | 1 | look left and right |
| head roll | STS3032 | 1 | tilt the head (curious look) |
| jaw | STS3032 | 1 | open the bill while talking |
| arm | STS3032 | 2 | one shoulder joint per arm |

Every servo is a smart bus servo with a 12-bit magnetic encoder.  It reports position, speed,
load, voltage and temperature, which the walking policy needs.  The legs use the 50 kg·cm
STS3250 because a leg servo must hold the robot on one foot, react fast enough to catch a
stumble, and survive falls.  The sim shows standing needs only 13 % of its rated torque and a
deep crouch 28 % (on one foot, about double), which leaves room for dynamic moves and
for wear.

The legs are 58.6 mm thigh and 61.6 mm shin, in the same layout as Microduck's: hip yaw on top,
then a roll/pitch pair, a backward-bending knee, and the ankle.  The neck is two pitch joints
in series, so PIP can stretch up, duck its head, and look at the floor in front of its feet.

### Shell and printing

- PETG shells, 2.2 mm walls; TPU 95A soles and jaw pad.  About 600 g of PETG and 60 g of TPU.
- **No heat-set inserts** (they need a soldering iron).  Covers use self-tapping screws into
  printed bosses; load-bearing joints use machine screws into captive (trapped) nuts.
- The battery hangs in a backpack behind the hips, under a grey door that slides off upwards,
  so a pack can be swapped in seconds.
- `blender/build_pip.py` builds every part at true scale.  Its packaging check confirms that
  no two internal parts overlap and nothing pokes through the shells.

### Clearance limits

Measured on the model with `blender/check_clearance.py` (triangle-level collision of the real
shapes).  The firmware clips every joint command to these limits, and the simulation uses the
same numbers.

| Motion | Limit |
|---|---|
| Chin tuck (neck pitch + head pitch) | 155° total, e.g. 90° + 65°; beyond that the eye ring or jaw meets the ultrasonic cans |
| Leg fold, head neutral or tucked up to 95° | hip −95°, knee −65° |
| Leg fold, chin tucked past 95° | legs can't fold forward (the feet hit the hood) |

## 4. Electronics layout

![x-ray](../renders/pip_xray.png)

| Where | What |
|---|---|
| **Head** | AI Camera (centre), 12-LED eye ring + NeoDriver, OLED, laser + MOSFET driver, ReSpeaker Lite with its mics under the top of the hood, Hack Pack speaker, head yaw / roll / jaw servos |
| **Chest, top** | Raspberry Pi 5 + Active Cooler + AI HAT+ 2; bus adapters A and B on the side walls; the **spare bay** (green in the x-ray) |
| **Chest, middle** | electronics tray: BNO085 IMU at the centre, close to the hips |
| **Chest, bottom (power bay)** | 5 V 5 A buck, 6 V UBEC, power switch, 10 A fuse, INA228 monitor, two WAGO bus bars; bus adapter C between the hip-yaw servos; ultrasonic sensor at the front |
| **Back** | 3S LiPo in its cradle under the battery door, red rocker switch, cooling vents |

Full wiring, pin map, power tree and servo IDs: [`WIRING.md`](WIRING.md).  Every part, price
and link: [`BOM.md`](BOM.md).

### Why these boards

- **Raspberry Pi 5 + AI HAT+ 2.**  The Raspberry Pi AI Camera only works with a Raspberry
  Pi, so the brain had to be one.  The AI HAT+ 2's Hailo-10H has 8 GB of its own memory, so a
  small language model runs on the HAT and leaves the Pi's 8 GB for speech, vision and motion.
  Raspberry Pi's own figures show it processing a prompt about six times faster than the Pi's
  CPU.
- **Raspberry Pi AI Camera (Sony IMX500).**  It runs a detection network on the sensor itself
  and sends the results with every frame, so finding people, pets and objects costs the Pi
  almost nothing.
- **Feetech STS bus servos.**  Off the shelf, much cheaper than comparable Dynamixels, three
  wires daisy-chained, and with full feedback for a learned walking policy.
  The 12 V STS3250 and STS3215 are the same size, so you can start with the cheap ones in the
  legs and upgrade later.
- **ReSpeaker Lite.**  Its XMOS chip does echo cancellation, noise suppression and beamforming,
  so PIP can hear you while it is talking and its servos are whirring.  It is a plain USB sound
  card to Linux, and it has the speaker amplifier on board.
- **STEMMA QT / Qwiic boards.**  The IMU, power monitor, ultrasonic, OLED and LED driver all
  plug into one 4-wire chain with no soldering.  The NeoDriver and the MOSFET driver come with
  screw terminals already fitted.

## 5. Software and AI (all on board)

```mermaid
flowchart TB
    subgraph SENSE["senses"]
        CAM["AI Camera<br/>detections on the sensor"]
        LAS["laser dot<br/>depth"]
        US["ultrasonic<br/>obstacles"]
        MIC["ReSpeaker<br/>clean audio"]
        IMU["IMU + servo feedback"]
    end
    subgraph MIND["Pi 5 + AI HAT+ 2"]
        WAKE["wake word<br/>'hey PIP'"] --> STT["speech to text<br/>Whisper, Pi CPU"]
        STT --> LLM["small LLM / VLM<br/>on the Hailo-10H"]
        LLM --> BT["behaviour engine<br/>moods, tricks, safety"]
        BT --> TTS["text to speech<br/>Piper"]
        BT --> POL["motion policies<br/>ONNX at 50 Hz<br/>walk · stand · hop<br/>get up · roll"]
    end
    MIC --> WAKE
    CAM --> BT
    LAS --> BT
    US --> BT
    IMU --> POL
    POL --> SERVO["17 servos"]
    TTS --> SPK["speaker + jaw"]
    BT --> FACE["eye ring + OLED"]
```

- **OS:** Raspberry Pi OS (64-bit).  Separate processes for motion, perception, voice and
  behaviour, talking over a small local message bus.  The motion process runs at real-time
  priority on its own CPU core.
- **Motion:** neural-network policies trained in simulation and exported to ONNX run at
  50 Hz.  They read the IMU, joint positions and speeds, and the last action, and write 17
  joint targets.  The behaviour engine picks the policy (walk, stand, hop, get up) and sends
  it velocity and head commands.
- **Vision:** the IMX500 does object and person detection on the sensor (Raspberry Pi
  provides ready-made models for it).  The camera image also goes to the vision-language
  model when you ask "what do you see?".
- **Voice:** wake word with openWakeWord, then speech to text with Whisper on the Pi's CPU.  A
  small language model on the Hailo-10H writes PIP's answer and can call tools (`walk_to`,
  `wave`, `look_at`, `dance`, `say`).  Piper speaks the answer, and the jaw servo follows the
  speech volume.
- **Moods:** neutral, happy, curious, listening, scanning, sleepy and love, shown on the eye
  ring and the OLED and driven by events (voices, faces, being picked up, falls, battery level).

![moods](../renders/pip_moods.png)

## 6. Depth from the AI Camera and the Hack Pack laser

![depth](../renders/pip_depth.png)

The laser points straight ahead, parallel to the camera, 38 mm to one side.  The camera sees the
red dot offset from the centre of the image by *x* pixels.  The closer the object, the bigger the
offset: **Z = f · b / x** (*f* is the focal length in pixels, about 480 for a 640-pixel-wide
frame; *b* = 38 mm).

| Distance | Dot offset | Depth change for one pixel of offset |
|---|---|---|
| 30 cm | 61 px | about 5 mm |
| 1 m | 18 px | about 55 mm |
| 2 m | 9 px | about 22 cm |

The laser is on for one frame and off for the next.  Subtracting the two frames leaves only
the dot, so PIP finds it even in daylight, and finding the dot's centre to a fraction of a pixel
improves the numbers above several times.  Calibrate *f · b* once by pointing PIP at a wall at
known distances.  The ultrasonic sensor covers what the dot misses (glass, black cloth, wide
obstacles).

**Laser safety:**
- Use a **Class 2 (under 1 mW)** module only.
- It is pulsed: on for one camera frame (about 1/30 s) per reading, a few readings a second.
- The firmware blanks it whenever the AI Camera sees a person or a pet.
- The beam points level or down at the floor, never up at eye height on purpose.

## 7. What the physics says (honest results)

`sim/pip_sim.py` is a MuJoCo model built from the same geometry, masses and servo limits
([`sim/sim_report.md`](../sim/sim_report.md), [`sim/README.md`](../sim/README.md)).

| Question | Answer |
|---|---|
| Standing and walking | Easy.  Knee servos use 13 % of their rated torque standing and 28 % in a deep crouch, on two feet |
| Jumping | **Hops only.** The feet clear the floor by about 7 mm for about 30 ms (4 mm with the budget STS3215 legs).  Strong servos are geared for torque, not speed: the hips can't rise faster than about 0.4 m/s |
| Aerial flip | **No.** It needs a 25–50 cm jump (2–3 m/s take-off), five times faster than the legs can push.  That takes brushless leg motors, not bus servos |
| Forward roll (ground somersault) | **Not proven.** The best scripted roll in the 2-D sim turns PIP 133° and falls back; going over the head needs about 1.9 J more than lying face down |

![poses](../renders/pip_poses.png)

### The plan for the somersault

![somersault motion study](../renders/pip_somersault.png)

The real Microduck does its tricks with policies learned in 3-D simulation, where the robot
can also roll slightly over a shoulder, which a side-view model can't try.  PIP's plan is the
same; the motion study above is the target.  If the 3-D training also comes up short, these
design changes lower the barrier, best first:

1. **Deeper chin tuck.**  With a 180° tuck the barrier drops from 209 mm to 163 mm of
   centre-of-mass height (PIP stands at 186 mm).  Recess the ultrasonic cans and slim the nose
   so the head can fold further.
2. **Lighter head.**  Move the ReSpeaker into the chest and use a smaller speaker.
3. **Longer arms.**  Give them reach to push off the floor at the top of the roll.

## 8. Why PIP is 42 cm and not 27 cm

Microduck stands about 27 cm tall.  PIP is Microduck scaled by 1.4 (38 cm) plus a chest 40 mm
taller (42 cm), because:
- an STS3250 is 45 × 25 × 35 mm;
- a Pi 5 with its cooler and the AI HAT+ 2 is a 56 × 89 × 31 mm stack;
- you asked for a bigger electronics chest and an AI Camera in the face.

At 1.0× none of that fits.  At 1.4× the legs still have plenty of torque (torque needs grow with
the fourth power of size and the STS3250 has 2–3× what PIP needs).  But speed doesn't scale up
as well, which is why the hops are small.  A smaller PIP would need custom actuators and a
smaller computer, which goes against the "regular servos" and "AI Camera" requests.

## 9. Training the walk (and the rest) in simulation

1. **3-D model.**  Export an MJCF of all 17 joints from the Blender model (joint frames, masses,
   inertias, simple collision shapes).  `sim/pip_sim.py` already has the 2-D version.
2. **Servo models.**  Measure each servo type on a bench (torque–speed, friction, backlash,
   delay) and fit a motor model.  This step makes sim-to-real work.
3. **Train with PPO.**  Use MuJoCo (the [microduck_rl](https://github.com/pollen-robotics/microduck_rl)
   recipe) or Isaac Lab (as in [NVIDIA's Microduck guide](https://huggingface.co/blog/nvidia/microduck-isaac-lab-sim-to-real)).
   Train these skills: walk with velocity commands, stand and balance, get up from the front
   and from the back, hop, and later the roll.
4. **Domain randomisation.**  Vary mass (±10 %), friction, servo strength (±15 %), latency
   (5–20 ms) and IMU noise, so the policy works on the real robot.
5. **Deploy.**  Export to ONNX and run at 50 Hz on the Pi.  The first tests run on a harness,
   then on a foam mat.

## 10. Build phases

1. **Order and test-print.**  Order the parts.  Print one servo pocket, one horn coupler and the
   face plate first to check the fit.  Measure the Hack Pack speaker and laser.
2. **Bench electronics.**  Set up the Pi, HAT, camera and ReSpeaker on the desk.  Check every
   address on the I²C chain.  Set each servo's ID and test one bus.  Check the power path with
   the INA228.
3. **Legs on a stand.**  Assemble the legs, calibrate the zero positions, and sweep every joint
   inside the clearance limits.
4. **Head and face.**  Calibrate the camera and laser depth (*f · b*), set up the eye-ring and
   OLED moods, and sync the jaw to speech.
5. **Simulation and RL.**  Build the 3-D model and train walking, standing and getting up.
   Test on a harness.
6. **Tricks.**  Hops, then roll attempts on a foam mat.
7. **Personality.**  Voice, LLM tools and behaviours.

## 11. Safety

- **Power off:** the red rocker on the back cuts all power.  Shut the Pi down from software
  first when you can ("PIP, go to sleep").
- **Pinch points:** strong leg servos.  Keep fingers out of the knees and hips while PIP is
  powered.  A voice "stop" or a pick-up (detected by the IMU) relaxes the legs.
- **LiPo:** charge to 4.00 V per cell, on a fire-safe surface, never unattended.  PIP sits down
  at 9.9 V.
- **Laser:** Class 2 only; pulsed; blanked when it sees a person or a pet.

## 12. Files

| Path | What |
|---|---|
| `blender/build_pip.py` | builds the whole robot in Blender, rigged (one bone per servo), with a packaging check |
| `blender/render_pip.py` | renders every image in `renders/` and exports `pip.blend` and `pip.glb` |
| `blender/check_clearance.py` | measures the joint clearance limits |
| `blender/pip.blend`, `blender/pip.glb` | the model; the GLB opens in any 3D viewer |
| `blender/legacy/` | the first PIP design (a plain robot, before the Microduck style) |
| `sim/` | the MuJoCo physics check and its report |
| `docs/` | this document, the wiring guide and the bill of materials |
