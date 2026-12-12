# PIP Mini: a budget Microduck-style companion robot

![PIP Mini](renders/pip_hero.png)

PIP Mini is a two-legged robot, 30 cm tall, that walks (slowly), bobs, listens, talks, sees in
depth and shows its moods.
- **Built round your parts:** a Raspberry Pi 5, 9 g hobby servos, a microphone, a speaker, a
  laser and LEDs.  For now every other electronic part counts as yours too, so the build costs
  **£53 of filament**, plus up to £5.99 of screws and cable ties.
- **Local and solder-free:** all its AI runs on the Pi, and nothing in it is soldered.
- **The look:** a fan design inspired by Pollen Robotics' open-source
  [Microduck](https://pollen-robotics.com/microduck/).  It adds two small arms, a taller chest
  for the electronics, and a face built round a small camera and your laser for depth.

| | |
|---|---|
| Size | 302 mm tall, 137 × 138 mm footprint, about 709 g |
| Motion | 16 × 9 g servos (yours) on one PCA9685 board: 5 in each leg, plus neck, head nod, head turn, jaw and two arms |
| Brain | your Raspberry Pi 5, all on board: wake word, speech, faces and toys, laser depth, walking and balance, and 13 cheerful feelings, each made and tested in simulation ([software](docs/SOFTWARE.md)) |
| Senses | OV5647 camera + your laser for depth; HC-SR04 ultrasonic; MPU-6050 IMU; microphone |
| Face and voice | an eye ring lit by your LEDs, an opening jaw, your speaker on a USB sound card |
| Power | 2S 1000 mAh LiPo in the backpack: about 20 min of walking or 40 min of sitting and talking |
| Build | 275 g of 3D prints (white and orange PLA, yellow TPU soles); plugs, screw terminals, WAGO levers and jumpers.  No soldering. |
| Cost | **The build: £53** of filament from one shop with free delivery, plus up to £5.99 of screws and cable ties.  The electronics count as yours for now; bought new they would add **£82.72** before postage ([BOM](docs/BOM.md)). |

**Honest abilities** (from the physics checks: [walking, jumping, rolling](sim/sim_report.md) and
[falls](sim/getup_report.md)):
- **Walking:** yes, slowly.  Expect short, careful steps.  On one foot the hip-roll servo works
  hardest, at up to 52 % of its stall torque.
- **Jumping:** a bounce.  The feet lift about 2 mm, because 9 g servos are too weak for real
  jumps.
- **Aerial flips:** impossible.
- **Forward roll (somersault):** a stretch goal, not proven.  The best scripted roll gets 98°
  round and falls back.
- **Getting up after a fall:** no, not by itself.  It can kick itself off its back onto a side,
  and from face down push up onto its knees and head, but its hip servos are too weak and its
  legs too short to stand up from there.  So when it falls, the plan is for it to ask to be
  picked up.

## Pictures

| | |
|---|---|
| ![design sheet](renders/pip_design_sheet.png) | ![x-ray](renders/pip_xray.png) |
| general arrangement, 3 views with dimensions | what's inside (green = spare bay) |
| ![poses](renders/pip_poses.png) | ![moods](renders/pip_moods.png) |
| poses | moods on the LED eye ring |
| ![depth](renders/pip_depth.png) | ![somersault](renders/pip_somersault.png) |
| depth from the camera and your laser | the forward-roll motion study |

![getting up](renders/pip_getup.png)

Trying to get up after a fall, replayed from the 3-D physics model: it kicks off its back onto a
side, rolls from a side onto its back, and from face down gets onto its knees and head, but not
its feet.

![colour options](renders/pip_squad.png)

## What's here

| Path | What |
|---|---|
| [`docs/DESIGN.md`](docs/DESIGN.md) | the design: what you asked for, mechanics, electronics, software, depth, physics results, build plan |
| [`docs/SOFTWARE.md`](docs/SOFTWARE.md) | the software: install, first-time set-up, every model and how well it did in simulation |
| [`docs/WIRING.md`](docs/WIRING.md) | power, servo channels and horn angles, sensors, the Pi pin map: every connection without solder |
| [`docs/BOM.md`](docs/BOM.md) / [`BOM.csv`](docs/BOM.csv) | every part with its UK price, link, place in the robot and how it connects |
| [`blender/build_pip.py`](blender/build_pip.py) | builds the rigged robot in Blender at true scale (one bone per servo) and checks that everything fits |
| [`blender/pip.blend`](blender/pip.blend), [`blender/pip.glb`](blender/pip.glb) | the 3D model (the GLB opens in any 3D viewer) |
| [`blender/render_pip.py`](blender/render_pip.py) | makes the images in `renders/` (the get-up strip comes from `sim/replay_getup.py`) |
| [`blender/check_clearance.py`](blender/check_clearance.py) | measures how far each joint can move before parts collide |
| [`sim/`](sim/) | MuJoCo physics checks: holding torques, hopping, flips and the forward roll (2-D); falls and getting up (3-D, all 16 joints) |
| [`pi/`](pi/) | the robot's software (`pipmini`), its trained models (`pi/models/`, each with a test card), set-up tools, tests and the installer; also the eye LED strip test |
| [`train/`](train/) | the simulators, trainers and tests that made the models (physics, rendered rooms, synthetic voices, the whole brain) |
| [`viewer/`](viewer/) | a 3D viewer page: turn PIP Mini, try its poses and moods, move each joint, X-ray it |
| `blender/legacy/`, `renders/legacy/` | the first PIP design, from before the Microduck style |

The bigger PIP (42 cm, Feetech bus servos, AI HAT+ 2) is still in the git history, at commit
`db8f123`.

## The software

Everything runs on the Pi with no internet.  Each job (walking, sitting, fall warning, faces,
toys, movement, distance, wake word, speech, meaning, feelings) has two or more models, made the
way NVIDIA Isaac Sim is used: by trial and error in simulation.  Simulated PIPs, each built a
little differently, fell over thousands of times in MuJoCo; the eye learned from thousands of
rendered rooms; the ears from thousands of synthetic voices in simulated rooms.  Then the whole
brain ran on a simulated PIP and the bugs it showed were fixed.  In the last whole-brain test it
greeted people, went over to toys, went to sleep when the lights went off, got through hard
pushes, never woke itself with its own voice, and stopped short of a wall: 3 of 3 runs of each.
8 of 12 spoken commands were done first time, and for the other 4 it asked to hear them again.
All of this is simulation: real voices, rooms and servos will differ, so expect some tuning.

PIP is always cheerful: its 13 feelings are all pleasant or kind, and bad moments (a fall, a
telling-off) turn into "whoops!" and "I'll do better!".

Install it with three commands on Raspberry Pi OS Lite, then set it up and run it:
[SOFTWARE.md](docs/SOFTWARE.md).

## Turn PIP Mini around in 3D

`viewer/index.html` shows the model in a web browser.  You can:
- drag to turn it;
- pick a pose or a mood;
- move each joint (it warns before parts collide);
- switch on the X-ray to see the spare bay.

It loads three.js from the jsDelivr CDN, so it needs internet.  From `pip-robot/`, serve the
folder:

```bash
python -m http.server 8000
```

Then open <http://localhost:8000/viewer/>.  Opening `index.html` straight from disk won't load
the model.

## Rebuild the model and the pictures

Tested with Blender's `bpy` 5.3 Python module on Python 3.13 (`pip install bpy pillow`).  With
the module, use `python build_pip.py --save pip.blend` instead of the `blender` commands.  With
the Blender app, Blender's own Python needs Pillow too, because it draws the sheets.  Run these
from `blender/`.

Build the model, check that everything fits, save it, and write the parts list for the physics
check:

```bash
blender --background --python build_pip.py -- --save pip.blend --masses ../sim/pip_masses.json
```

Render the pictures and export `pip.blend` and `pip.glb` (about 20 min on 4 CPU cores):

```bash
blender --background --python render_pip.py
```

Render a quick, low-quality set:

```bash
blender --background --python render_pip.py -- --quick
```

Measure the joint clearance limits:

```bash
blender --background --python check_clearance.py
```

Then run the physics check from `sim/`.  It reads `sim/pip_masses.json`:

```bash
pip install mujoco numpy
```

```bash
python pip_sim.py
```

For the 3-D falls and get-ups, export the 3-D model with Blender's Python, run the check, then
replay the moves on the Blender model (clearance, and the get-up picture):

```bash
python make_pip3d.py
```

```bash
python pip3d.py
```

```bash
python replay_getup.py --render
```

After `render_pip.py`, update the 3D viewer's data and pictures from `viewer/`:

```bash
python make_viewer_data.py
```

## Still open

- **"…can you also make room for"**: the request was cut off.  There is a 40 × 20 × 14 mm
  spare bay at the top of the chest, ready for whatever it was.
- **Your parts:** check these before ordering (details under "Parts to check before ordering"
  in the [BOM](docs/BOM.md)):
  - how many 9 g servos you have, and that they are 180° positional ones;
  - the speaker's size and plug;
  - the laser's class and voltage;
  - that your LED strip is an addressable 5 V one (pads marked 5V, DIN, GND);
  - what kind of microphone you have.

## Credits and license

PIP Mini is inspired by **Microduck** by **Pollen Robotics**
([pollen-robotics/microduck_rl](https://github.com/pollen-robotics/microduck_rl)) and is not
affiliated with them.  Some of its outlines were traced from Microduck's model files, so the
PIP 3D design is shared under **CC BY-NC-SA 4.0** (non-commercial).  Details are in
[`NOTICE.md`](NOTICE.md).
