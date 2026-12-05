# PIP: a Microduck-style companion robot

![PIP](renders/pip_hero.png)

A two-legged robot, 42 cm tall, that walks, hops, listens, talks, sees in depth and shows its
moods.  All its AI runs on the robot, and nothing in it is soldered.  It is a fan design
inspired by Pollen Robotics' open-source [Microduck](https://pollen-robotics.com/microduck/),
with two small arms, a taller chest for the electronics, off-the-shelf Feetech servos, and a
face built around a Raspberry Pi AI Camera and a depth laser.

| | |
|---|---|
| Size | 420 mm tall, 201 × 174 mm footprint, 2.21 kg |
| Motion | 17 Feetech STS bus servos (8 × STS3250 legs, 4 × STS3215 hip yaw and neck, 5 × STS3032 head, jaw and arms) |
| Brain | Raspberry Pi 5 8 GB + AI HAT+ 2 (Hailo-10H, 40 TOPS): local LLM/VLM, speech, vision |
| Senses | Raspberry Pi AI Camera (detection on the sensor) + Hack Pack laser for depth; ReSpeaker Lite 2-mic array; TCT40 ultrasonic; 9-DoF IMU; battery monitor |
| Face and voice | 12-LED eye ring, 0.96" OLED, opening jaw, the Hack Pack speaker |
| Power | 3S 2200 mAh LiPo in a swappable backpack, about 40 min |
| Build | 3D-printed PETG + TPU, plugs, screw terminals and WAGO levers: no soldering |
| Cost | about $1,968; $1,288 with budget leg servos ([BOM](docs/BOM.md)) |

**Honest abilities** (from the [physics check](sim/sim_report.md)):
- **Walking:** yes, with a big torque margin.
- **Hopping:** yes, but small: the feet clear the floor by about 7 mm.
- **Aerial flips:** impossible with bus servos.
- **Forward roll (somersault):** a goal to be learned in 3-D simulation, not yet proven.

## Pictures

| | |
|---|---|
| ![design sheet](renders/pip_design_sheet.png) | ![x-ray](renders/pip_xray.png) |
| general arrangement, 3 views with dimensions | what's inside (green = spare bay) |
| ![poses](renders/pip_poses.png) | ![moods](renders/pip_moods.png) |
| poses | moods on the eye ring and the OLED |
| ![depth](renders/pip_depth.png) | ![somersault](renders/pip_somersault.png) |
| depth from the camera and the laser | the forward-roll motion study |

![colour options](renders/pip_squad.png)

## What's here

| Path | What |
|---|---|
| [`docs/DESIGN.md`](docs/DESIGN.md) | the design: requirements, mechanics, electronics, software, sim results, build plan |
| [`docs/WIRING.md`](docs/WIRING.md) | power tree, servo buses and IDs, I²C chain, Pi pin map: every connection without solder |
| [`docs/BOM.md`](docs/BOM.md) / [`BOM.csv`](docs/BOM.csv) | every part with price, link, location and how it connects |
| [`blender/build_pip.py`](blender/build_pip.py) | builds the rigged robot in Blender at true scale (one bone per servo) |
| [`blender/pip.blend`](blender/pip.blend), [`blender/pip.glb`](blender/pip.glb) | the 3D model (the GLB opens in any 3D viewer) |
| [`blender/render_pip.py`](blender/render_pip.py) | makes every image in `renders/` |
| [`blender/check_clearance.py`](blender/check_clearance.py) | measures how far each joint can move before parts collide |
| [`sim/`](sim/) | MuJoCo physics check: holding torques, hopping, flips, the forward roll |
| [`viewer/`](viewer/) | a 3D viewer page: turn PIP, try its poses and moods, move each joint, X-ray it |
| `blender/legacy/`, `renders/legacy/` | the first PIP design, before the Microduck style |

## Turn PIP around in 3D

`viewer/index.html` shows the model in a web browser: drag to turn it, pick a pose or a mood,
move each joint (it warns before parts collide), and switch on the X-ray to see the spare bay.
It loads three.js from the jsDelivr CDN, so it needs internet.  From `pip-robot/`, serve the
folder:

```bash
python -m http.server 8000
```

Then open <http://localhost:8000/viewer/>.  Opening `index.html` straight from disk won't load
the model.

## Rebuild the model and the pictures

Tested with Blender's `bpy` 5.3 Python module on Python 3.13 (`pip install bpy pillow`); with
the module, use `python build_pip.py --save pip.blend` instead of the `blender` commands.  With
the Blender app, Blender's own Python needs Pillow too (it draws the OLED screens and the
sheets).  Run these from `blender/`.

Build the model and save it:

```bash
blender --background --python build_pip.py -- --save pip.blend
```

Render every picture and export `pip.blend` and `pip.glb` (about 30 min on 4 CPU cores):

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

Then run the physics check from `sim/`:

```bash
pip install mujoco numpy
python pip_sim.py
```

After `render_pip.py`, update the 3D viewer's data and pictures from `viewer/`:

```bash
python make_viewer_data.py
```

## Still open

- **"…can you also make room for"**: the request was cut off.  There is a 50 × 34 × 16 mm
  spare bay at the top of the chest, ready for whatever it was.
- **Hack Pack parts**: the speaker's size and plug, and the laser's class and voltage (see
  "Parts to check before ordering" in the [BOM](docs/BOM.md)).

## Credits and license

PIP is inspired by **Microduck** by **Pollen Robotics**
([pollen-robotics/microduck_rl](https://github.com/pollen-robotics/microduck_rl)) and is not
affiliated with them.  Some of PIP's outlines were traced from Microduck's model files, so the
PIP 3D design is shared under **CC BY-NC-SA 4.0** (non-commercial).  Details are in
[`NOTICE.md`](NOTICE.md).
