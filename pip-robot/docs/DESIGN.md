# PIP Mini: design document

PIP Mini is a small two-legged companion robot built around things you already have: a
Raspberry Pi 5, 9 g hobby servos, a microphone, a speaker, a laser and LEDs.  For now every other
electronic part counts as yours too, so the bill is the build itself: **£53 of filament**, plus
up to £5.99 of screws and cable ties.

PIP Mini keeps the look of the bigger PIP design, a fan design inspired by Pollen Robotics'
Microduck.  That means:
- a loaf-shaped head with one big camera eye and an orange bill that opens;
- a neck that leans back;
- backward-bending "bird" legs with chunky feet.

It also keeps the two small arms and the tall chest you asked for.  Nothing in it is soldered,
and all its thinking runs on the Pi.

![PIP Mini](../renders/pip_hero.png)

## 1. What you asked for, and where it is

| you asked for | in PIP Mini |
|---|---|
| the build without electronics at about £50 | £53 of filament (white and orange PLA, yellow TPU) from one shop with free delivery, plus up to £5.99 of screws and cable ties.  The electronics count as yours for now; their prices (£82.72 if all bought new) stay in the [BOM](BOM.md) for the total later. |
| use my Raspberry Pi 5 and 9 g servos | the Pi 5 stands upright in the chest; 16 × 9 g servos on one PCA9685 board |
| use my microphone, speaker, laser and LEDs | speaker under the head's top grille, laser in the face beside the lens, your LED strip round the eye ring.  The USB sound card has a microphone too, in case yours doesn't suit. |
| look almost exactly like the Microduck | head and legs follow the Microduck's shapes (head at 0.92×, legs at 0.84×) |
| two small arms, a taller chest | two 1-DOF arms on 9 g servos; the chest is 104 mm tall to hold the Pi 5 |
| camera in the face, laser for depth | an OV5647 camera in the eye, the laser 25 mm beside it: depth by triangulation (section 6) |
| ultrasonic sensor | an HC-SR04 looks out of the chest |
| walk, jump, somersault | walks slowly; "jumps" are small bounces; the somersault is a stretch goal (section 7) |
| quite smart, all on board | wake word, speech, a small language model, vision and the voice all run on the Pi 5 (section 5) |
| no soldering | plugs, screw terminals, WAGO levers and jumpers only ([WIRING](WIRING.md)) |
| "…can you also make room for" | your message was cut off here.  There is a 40 × 20 × 14 mm spare bay at the top of the chest, ready for whatever it was. |

## 2. Key numbers

| | |
|---|---|
| Size | 302 mm tall, 137 mm wide, 138 mm front to back |
| Mass | about 709 g, worked out from the 3D model ([details](../sim/sim_report.md)) |
| Joints | 16: per leg hip yaw, hip roll, hip pitch, knee, ankle; neck pitch, head pitch, head turn, jaw, two arms |
| Brain | Raspberry Pi 5 (yours) |
| Senses | OV5647 camera + your laser (depth), HC-SR04 ultrasonic, MPU-6050 IMU, the sound card's microphone |
| Face and voice | eye ring lit by your LED strip, opening jaw, your speaker |
| Power | 2S 1000 mAh LiPo in a backpack: about 20 min walking or 40 min sitting and talking |
| Printing | 275 g: 181 g white PLA, 72 g orange PLA, 23 g yellow TPU; every part fits a 180 × 180 mm bed |

## 3. Mechanics

![design sheet](../renders/pip_design_sheet.png)

### Joints

Every joint is a 9 g servo (SG90 size: 22.8 × 12.2 mm body) driving its part through a horn.  The
servos sit in printed pockets with their own mounting screws.

| joint | where | notes |
|---|---|---|
| hip yaw ×2 | in the bottom of the chest, axis vertical | turns each leg for steering |
| hip roll ×2 | under the hip-yaw horns, axis front to back | shifts the weight over the standing foot |
| hip pitch ×2 | inside the thigh pods | swings the leg |
| knee ×2 | at the bottom of the thigh pods | bends backwards, like a bird's |
| ankle ×2 | on the shin, above the foot | keeps the foot flat |
| neck pitch | inside the chest's front "nose" | leans the neck |
| head pitch | at the top of the neck | nods the head |
| head turn | in the head floor | looks left and right |
| jaw | in the head's side | opens the bill when PIP talks |
| arm ×2 | in the chest's upper side walls | raises each arm |

Fit each horn with the servo centred so the joint's working range sits inside the servo's 180°
(table in [WIRING section 2](WIRING.md#2-servos)).

### Shell and printing

The printed parts weigh 275 g, worked out from the 3D model:

| filament | parts | weight |
|---|---|---|
| white PLA | chest, nose, hood, face plate, arm and thigh pods, all the brackets, battery door, eye ring, LED holder | 181 g |
| orange PLA | bill lip and tray, jaw and its arms, foot trays and walls, mittens | 72 g |
| yellow TPU 95A | the two soles, the bill pads and the mitten pads | 23 g |

- **Settings:**
  - the chest, nose, arm pods and battery door are thin shells with 1.6 mm walls (four lines
    of a 0.4 mm nozzle);
  - the other PLA parts use 4 walls and 15 % infill;
  - the TPU parts use 4 walls and 25 % infill, printed slowly (about 20–30 mm/s).
- **How it goes together:**
  - the chest is one box with a lid at the back, plus the nose;
  - the head is a hood, a face plate, the bill and the jaw;
  - each leg has a thigh pod, a shin plate and a foot;
  - the backpack is a sliding door that holds the battery.
- **Eye ring:** printed in white, thin enough to glow in the colour of the LEDs behind it.  Colour
  the LED holder black with a marker so that light doesn't leak round the sides.
- **No TPU?**  Print the soles and the bill pads in orange PLA, and stick rubber feet under the
  soles for grip (see the [BOM](BOM.md#the-build-bill)).
- **No heat-set inserts** (fitting those needs a soldering iron): M2 self-tapping screws go into
  printed bosses.

### Clearance limits

`blender/check_clearance.py` moves the 3D model through its joint ranges and tests every part
against every other part:
- **Chin tuck:** neck pitch plus head pitch is clear up to **150°**.  At 155° the eye ring or
  the jaw reaches the ultrasonic sensor's cans.
- **Leg folds:** clear to **hip −95° with knee −40°**, or **hip −70° with knee −70°**.  Deeper
  folds put the ankle servos or the feet into the chest.

The physics check keeps its motions inside these limits, and the 3D viewer warns when a pose
goes past them.

## 4. Electronics layout

![x-ray](../renders/pip_xray.png)

The chest, seen from the front:
- **Raspberry Pi 5:** stands upright against the back, its ports facing down, with the cooler
  under the back vents.
- **Ultrasonic sensor:** behind the front wall; its two cans look out through the chest.
- **Right wall:** the PCA9685 servo board, upright, with the two UBECs in front of it.
- **Left wall:** the MOSFET board for the laser, with the two WAGOs that feed the Pi below it.
- **Floor:** the IMU, the two battery WAGOs and the hip-yaw servos.
- **Top:** the arm servos in the side walls, the neck servo in the nose, and the green spare bay.

The head holds:
- the camera behind the eye;
- the laser beside the lens;
- the LED strip round the eye ring (its holder isn't drawn yet: the model shows four single LEDs);
- the speaker under the top grille;
- the USB sound card;
- the head-turn and jaw servos.

The packaging check in `build_pip.py` makes sure no two parts overlap and nothing pokes through
a shell.  It includes the plugs on the boards and the jumpers sticking out of them, because on a
board this small the connectors take more room than the boards.

### Why these parts

- **PCA9685:** one I²C board drives all 16 servos with steady pulses.  The Pi's own PWM pins
  would jitter.  The generic board comes with every header fitted.
- **Two UBECs:** the servos' current spikes would reset the Pi if they shared its supply.
  Hobbywing's 3 A UBECs run from the 2S pack, give 5 A for a few seconds, and come with wires
  already on.
- **OV5647 camera:** £6.45 against about £70 for the AI Camera.  The Pi 5 does the vision
  itself.  (If you already have a Raspberry Pi AI Camera, it has the same 25 × 24 mm board and
  four mounting holes, but it is deeper and its lens is wider.  The face's camera mount and lens
  hole would need changing to suit it.)
- **USB sound card:** the Pi 5 has no audio jack.  This card has an amplifier for your speaker
  and a microphone, and needs no driver.
- **DFR0457 MOSFET board:** a Pi pin can't safely power a laser module.  This board switches it
  from a 3.3 V pin and has screw terminals.
- **2S 1000 mAh LiPo:** light (63 g), and enough current for 16 servos.

## 5. Software and AI (all on board)

The full software, its models and their test results are in [`SOFTWARE.md`](SOFTWARE.md).  In
short:

```mermaid
flowchart TB
    subgraph SENSE["senses"]
        CAM["OV5647 camera"]
        LAS["laser dot<br/>depth"]
        US["ultrasonic<br/>obstacles"]
        MIC["sound card mic"]
        IMU["MPU-6050<br/>tilt, falls, turning"]
    end
    subgraph MIND["Raspberry Pi 5 (no internet needed)"]
        WAKE["wake word 'hey PIP'<br/>learned head + keyword spotter"] --> STT["speech to text<br/>PocketSphinx + PIP's grammar<br/>(Vosk if installed)"]
        STT --> INT["meaning<br/>learned intent model + rules"]
        INT --> BT["behaviour engine<br/>11 behaviours, 10 times a second"]
        VIS["vision<br/>faces, toys, movement, light"] --> BT
        EMO["feelings<br/>13, always cheerful"] <--> BT
        BT --> TTS["voice<br/>Piper / eSpeak / chirps"]
        BT --> MOT["motion, 50 times a second<br/>step pattern + balance,<br/>gestures, fall warning"]
    end
    MIC --> WAKE
    CAM --> VIS
    LAS --> BT
    US --> BT
    IMU --> MOT
    MOT --> SERVO["16 servos<br/>via the PCA9685"]
    TTS --> SPK["speaker + jaw"]
    EMO --> FACE["eye LEDs"]
```

- **OS:** Raspberry Pi OS Lite (64-bit).  One Python program (`python3 -m pipmini`) runs the
  motion loop at 50 Hz, the brain at 10 Hz, and the ears and voice on their own threads.
  Everything is NumPy and OpenCV on the CPU; the neural networks are small enough for that.
- **Motion:** a walking step pattern (tuned by CMA-ES on thousands of randomised simulated
  PIPs) is turned into 16 servo angles by the leg IK, with IMU feedback on the hips and ankles.
  Sitting is a balanced crouch.  A learned fall warning spots falls about 0.3 s early; PIP then
  tucks its chin, relaxes its servos to save their gears, and asks to be stood up.  Gestures
  are half as big while it walks, which keeps it on its feet.
- **Vision:** faces (OpenCV Haar, tracked in body directions so PIP remembers people), toys and
  everyday things (a small detector trained on 24,000 rendered rooms), movement that ignores
  PIP's own head motion, lights going off, and distance from the laser dot (with the ultrasonic
  sensor as a second opinion for obstacles).
- **Voice:** "hey PIP" is heard by a small learned head on openWakeWord's speech features, with
  PocketSphinx keyword spotting as a second opinion.  The command is recognised against PIP's
  own grammar, checked (a mishearing makes PIP ask again rather than act), and turned into a
  meaning by a learned classifier.  PIP answers in a cheerful voice and its jaw follows it.
  There is no large language model: replies come from a set of cheerful lines, so they are
  quick and always kind.
- **Feelings:** 13, all pleasant or kind (joy, excited, love, curious, surprised, proud,
  playful, content, sleepy, concerned, embarrassed, determined, listening).  Bad events are
  reframed cheerfully, and overall pleasure can never fall below a floor, so PIP is always
  happy underneath.  The strongest feeling sets the eye LEDs, the voice and the gestures.

![moods](../renders/pip_moods.png)

## 6. Depth from the camera and your laser

![depth](../renders/pip_depth.png)

The laser sits 25 mm to the side of the camera lens and points straight ahead, parallel to the
camera.  Its red dot lands on whatever is in front of PIP.  The nearer the object, the further
the dot sits from the centre of the picture:

    distance Z = f × b / x
    f = focal length in pixels (about 635 px for a 640-pixel-wide OV5647 frame)
    b = 25 mm (laser-to-lens distance)
    x = the dot's offset from the image centre, in pixels

| distance | dot offset |
|---|---|
| 30 cm | 53 px |
| 1 m | 16 px |
| 2 m | 8 px |

To find the dot reliably, PIP takes two frames, one with the laser on and one with it off, and
looks for the red spot that changed.  That gives one accurate distance per pair of frames,
straight ahead of the eye.  Turning the head sweeps it like a radar.  With the ultrasonic
sensor's wider cone it is enough to avoid walls and to judge how far away a toy is.  Neither
looks down at the floor by PIP's feet, so PIP can't tell where a table or a stair ends: keep it
on the floor.

**Eye safety rules for the software:** use the laser only if it is Class 2 (under 1 mW) or
weaker; switch it on for one camera frame per reading, never continuously; and keep it off
whenever the vision sees a face, a person or a pet.

## 7. What the physics says (honest results)

From [`sim/sim_report.md`](../sim/sim_report.md), a MuJoCo model built from the 3D model's
masses and SG90 torque and speed limits:
- **Standing:** easy.  Each servo uses 12–20 % of its stall torque.
- **Walking:** yes, slowly.  On one foot the knee needs 24 % of stall and the hip-roll servo up
  to 52 %.  Expect short, careful steps of a few centimetres, about one a second, with the body
  swaying over each foot.  MG90S metal-gear servos in the hips and knees add margin and survive
  falls better.
- **Jumping:** a bounce.  The best hop lifts the feet about 2 mm; cheap clone servos don't
  leave the floor at all.  9 g servos are too weak for real jumps.
- **Aerial flips:** no; they would need a 19–34 cm jump.
- **Forward roll (somersault):** not yet.  The best scripted roll turns PIP Mini 98° and falls
  back, and an automatic search over the roll's timing also stalls at about 90°.  To get over
  its head, PIP Mini needs a lighter head or a whole-body move learned in 3-D simulation that
  rolls over a shoulder, the way the Microduck does.  Treat it as a stretch goal.

![somersault](../renders/pip_somersault.png)

From [`sim/getup_report.md`](../sim/getup_report.md), a full 3-D MuJoCo model of all 16 joints
exported from the Blender model, with real part shapes for floor and self-contact:
- **Getting up after a fall:** no, not by itself.  Shoved while standing, PIP Mini lands face
  down, on a side or flat on its back.
  - On its back, a fast 0.4 s kick of one leg rolls it onto a side (8 of 8 falls).
  - On a side, a half-second roll puts it on its back (6 of 6).  It can't roll onto its front:
    that means lifting its centre of mass 21 mm to get over its big head.
  - Face down, it folds its legs, tucks its chin and pushes up onto its knees and head, then
    stops, leaning 33° from upright.
- **Why:** its legs are short for its height, so with the soles flat its centre of mass is over
  its feet only when the body is within about 20° of upright.  Propped on its head the closest
  it gets is 48°, and as soon as the head lifts it tips forward again.  Swinging the body up
  faster than it tips needs more than the hips have: everything above them weighs 606 g, and two
  SG90s can hold that only within 36° of upright (55° with the chin tucked).  Servos twice as
  strong at the hips, neck and head didn't get it up either.
- **What it would take:** probably both limits moved at once: a lighter head and chest (or a
  lower centre of mass) and longer legs.  Stronger hip servos alone weren't enough in the sim,
  and these changes weren't tested; they would make a different robot.  For PIP Mini as it is,
  design for falls instead (section 5): fall slowly, protect the gears and ask for help.

![getting up](../renders/pip_getup.png)

## 8. Build phases

1. **Print and fit:** print the parts; fit each servo with its horn centred (WIRING section 2).
2. **Power on the bench:** wire the battery, fuse, WAGOs and UBECs; check both outputs read 5 V
   with the multimeter before anything else is connected.
3. **Brain and servos:** install the software ([SOFTWARE.md](SOFTWARE.md) section 2), connect
   the Pi and the PCA9685, and run `python3 -m pipmini.tools.check`, then
   `python3 -m pipmini.tools.calibrate servos` to set each servo's centre and direction.
4. **Senses:** camera, ultrasonic, IMU, sound card: `check` tests each on its own, then
   `calibrate imu`.
5. **Stand, then walk:** stand PIP held loosely over a soft surface, then walk on a grippy floor
   with a hand ready (SOFTWARE.md section 7).
6. **Voice and personality:** `enroll` your "hey PIP", then `mic_test`; then run PIP.
7. **Laser depth:** `calibrate laser` with a target at known distances.

## 9. Safety

- LiPo: charge outside the robot and never unattended; stop at the alarm; keep the fuse in;
  unplug the battery when PIP Mini is off.
- Laser: Class 2 or below only, pulsed, and off whenever the camera sees eyes.
- Servos pinch: keep fingers out of the legs while it moves.

## 10. What changed from the big PIP

The first Microduck-style PIP (42 cm, Feetech bus servos, AI Camera, AI HAT+ 2, about $1,968) is
still in the git history (commit `db8f123`).  PIP Mini keeps its look and layout but:
- uses your Raspberry Pi 5 and 9 g servos;
- has a smaller body sized round them (302 mm);
- swaps the AI Camera and AI HAT+ 2 for an OV5647 camera and the Pi's own CPU;
- swaps the 3S pack and bus servo adapters for a 2S pack, two UBECs and one PCA9685;
- drops the OLED and the head-roll servo.

## 11. Files

| file | what |
|---|---|
| [`blender/build_pip.py`](../blender/build_pip.py) | builds the rigged 3D model, checks the packaging, writes the masses |
| [`blender/render_pip.py`](../blender/render_pip.py) | makes every picture in `renders/` and exports `pip.blend` / `pip.glb` |
| [`blender/check_clearance.py`](../blender/check_clearance.py) | measures how far each joint can move before parts touch |
| [`sim/pip_sim.py`](../sim/pip_sim.py) | the physics check: standing, walking, jumping, rolling (2-D) |
| [`sim/make_pip3d.py`](../sim/make_pip3d.py), [`sim/pip3d.py`](../sim/pip3d.py) | the 3-D physics model, falls and get-ups |
| [`sim/replay_getup.py`](../sim/replay_getup.py) | replays the get-ups on the 3D model to check clearance |
| [`viewer/`](../viewer/) | the 3D viewer page |
| [`docs/BOM.md`](BOM.md), [`docs/WIRING.md`](WIRING.md) | parts and wiring |
| [`docs/SOFTWARE.md`](SOFTWARE.md) | the software: install, set-up, the models and their test results |
| [`pi/`](../pi/) | the robot's software (`pipmini`), its trained models and its tests |
| [`train/`](../train/) | the simulators, trainers and tests that made and checked the models |
