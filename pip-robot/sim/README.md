# PIP Mini physics check

Two MuJoCo checks give honest answers about what PIP Mini can really do on 9 g hobby servos:

| script | model | question | report |
|---|---|---|---|
| `pip_sim.py` | side view (2-D) | can it walk, jump and somersault? | [`sim_report.md`](sim_report.md) |
| `pip3d.py` | full 3-D, all 16 joints | how does it fall, and can it get back up? | [`getup_report.md`](getup_report.md) |

```bash
pip install mujoco numpy
python pip_sim.py            # about 30 s; prints the report and writes sim_report.md
python pip_sim.py --search   # optional: CMA-ES search for a scripted roll (about 15 min on 3 cores)
python pip3d.py              # about 1 min; writes getup_report.md and getup_frames.json
```

## 1. Walking, jumping and rolling (2-D)

### What the model is

- **Side view (2-D).** A MuJoCo model in the sagittal plane: torso, neck, head and one merged
  leg (hip, thigh, shin, foot) that carries the mass and the torque of both legs.  It is good
  for anything symmetric: standing, crouching, hopping and a straight forward roll.  It cannot
  show stepping, sideways tipping or a roll over the shoulder.
- **Real geometry and masses.** `blender/build_pip.py --masses ../sim/pip_masses.json` writes
  every joint position and every part's mass and position from the 3D model.  Printed parts
  are weighed from their meshes, and bought parts from their real weights.  PIP Mini comes to
  about 709 g, with its centre of mass 161 mm up.  The legs are bird-style, with the knee behind
  the hip: thigh 35 mm, shin 37 mm.
- **Real servo limits.** Each joint motor follows a DC-motor torque–speed line,
  `|τ| ≤ stall · (1 − |ω| / ω₀)` while driving, with full stall torque while braking.  The
  gearbox's reflected motor inertia is added as joint armature.  Three servos are compared:

  | servo | stall torque | no-load speed |
  |---|---|---|
  | SG90 (TowerPro datasheet, 4.8 V) | 1.8 kg·cm | 0.10 s per 60° |
  | typical unbranded 9 g clone | 1.3 kg·cm | 0.12 s per 60° |
  | MG90S (metal gears, 6 V) | 2.2 kg·cm | 0.08 s per 60° |

- **Clearance limits instead of self-collision.** `feasible()` clips every joint target to
  what the Blender model can reach without parts colliding, and to each servo's 180° of
  travel.  The limits were measured with `blender/check_clearance.py`:
  - the chin tuck (neck pitch plus head pitch) stops at 150°, where the eye ring meets the
    ultrasonic sensor;
  - the legs fold to hip −95° with knee −40°, or hip −70° with knee −70°.

### What it found (short version)

| question | answer |
|---|---|
| Can the servos hold PIP Mini up? | Yes.  Standing takes 12–20 % of an SG90's stall torque per servo; a 30 mm crouch takes 43 % at the knees.  Hold deep crouches only briefly. |
| Can it walk? | Yes, slowly.  On one foot the knee needs 24 % of stall and the hip-roll servo up to 52 %, so expect short, careful steps of a few centimetres. |
| Can it jump? | Barely.  The best hop lifts the feet about 2 mm (SG90 or MG90S); clone servos don't leave the floor.  PIP Mini's "jump" is a bounce. |
| Aerial flip? | No.  It would need a 19–34 cm jump. |
| Forward roll? | Not with a script in this 2-D model.  The best scripted roll turns the body 98° and falls back; the CMA-ES search (two seeds) also stalls at about 90°.  Treat the roll as a stretch goal for a policy learned in 3-D simulation. |

The energy table in the report explains the roll: even with the chin tucked to the 150° limit,
the robot needs 354 mJ from lying face down to get over the head, and
after about 100° the legs can no longer reach the floor to push.

### Limits of this check

- 2-D only, and contact uses boxes in place of the real shells.
- Servo models are linear, with no backlash, deadband, compliance or control delay.  Real 9 g
  servos are noisier and less precise than this, so treat the margins as best cases.
- A learned policy in a full 3-D model would do better than any script here.  `pip3d.xml`
  (below) is that model.

## 2. Falling over and getting up (3-D)

### Files

| file | what it is |
|---|---|
| `make_pip3d.py` | exports `pip3d.xml` from the Blender model (run it with Blender's Python) |
| `pip3d.xml` | the 3-D MuJoCo model: 17 bodies, 16 joints, 709 g |
| `pip3d_ref.json` | the Blender model's masses and joint positions, to check the export against |
| `pip3d.py` | the falls, the get-up moves, the searches and the report |
| `getup_scripts.json` | the get-up moves it found, as key poses |
| `getup_frames.json` | the moves recorded every 20 ms, for the replay |
| `replay_getup.py` | replays the moves on the Blender model: part clearance, and `renders/pip_getup.png` |

```bash
python make_pip3d.py            # bpy module (pip install bpy), or:
blender --background --python make_pip3d.py
python pip3d.py --search        # optional: CMA-ES search for a face-down get-up (about 6 min on 3 cores)
python replay_getup.py --render # bpy module; about 1 min, plus about 5 min for the picture
```

### What the model is

- **Made from the Blender model.** One body per servo, at the rig's own joint positions and
  axes, with every part's mass where it sits.  The export is checked: the 3-D model's mass and
  centre of mass match the Blender model's, and in three poses that move all 16 joints every
  body's centre of mass lands within 0.001 mm of Blender's.
- **Real shapes.** 21 convex hulls (at most 120 points each) of the printed shells and servos
  touch the floor and each other: the legs, the arms, the head and the chest.  The torso is
  split into five hulls (chest, face plate, battery door, pelvis plate, ultrasonic sensor).
  The neck links' stop against the chest is a joint limit (−18°), because their hulls overlap
  the chest at every angle.
- **The same servos as the 2-D model:** SG90 stall torque and speed on every joint, with each
  servo's own position loop.
- **Grip.** Friction 0.9 for the TPU soles, 0.8 for the mitten pads and 0.5 for printed PLA,
  and every result is retried on floors with 0.5×–1.3× that grip.
- **Searches.** The get-up moves are key poses (each joint's angle and each move's time).  The
  face-down move was searched with CMA-ES, every candidate tried on three different falls;
  the others were found by sweeping simple one-move rolls.  Every key pose is clipped to the
  clearance limits above.
- **Clearance replay.** `replay_getup.py` poses the Blender model at every recorded instant and
  tests every part against every part of the other joints, triangle by triangle.

### What it found (short version)

**PIP Mini can't get back on its feet after a fall.  It can roll about on the floor and get up
onto its knees, but no further.**

| fall | what PIP can do |
|---|---|
| onto its back (only the flat battery door touches) | a fast kick of one leg, 0.4 s, rolls it onto a side: 8 of 8 falls, on all four floors.  The same move made slowly does nothing. |
| onto a side | a half-second roll puts it on its back: 6 of 6.  Rolling the other way, onto its front, means lifting its centre of mass 21 mm to get over its big head: 0 of 540 tries. |
| face down | it folds its legs, tucks its chin and pushes up onto its knees and head, leaning 33° from upright (3 of 4 floors).  Then it stops. |

Two things stop it standing up:
- **Its feet can't get under it.**  Its legs are short for its height: with the soles flat, its
  centre of mass is over its feet only when the body is within about 20° of upright.  Propped
  on its head, the closest it gets is 48°, so as soon as the head lifts it tips forward again.
- **Its hips are too weak to swing it up the rest of the way.**  Everything above the hips
  weighs 606 g.  Two SG90s can hold that only within 36° of upright with the head up (55° with
  the chin tucked), which is not enough to swing the body upright faster than it tips.

Servos twice as strong at the hips, neck and head (a hypothetical 3.6 kg·cm) don't fix it
either: the head prop still stops at 48°.  The report has the details, and
[`renders/pip_getup.png`](../renders/pip_getup.png) shows the three moves.

### Limits of the 3-D check

- The moves are scripts (key poses), not a learned policy.  A policy trained in this model
  could do better, but it would still have to beat the hip torque and the leg length above.
- Servo models are linear, as in the 2-D model, and hulls are simpler than the parts: where
  parts meet they press up to 1.2 mm into each other.
- Only the falls in the report were tried: shoves from six directions while standing still.
