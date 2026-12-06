# PIP Mini physics check

`pip_sim.py` gives a quick, honest answer to "can PIP Mini really walk, jump and somersault on
9 g hobby servos?".  It writes [`sim_report.md`](sim_report.md).

```bash
pip install mujoco numpy
python pip_sim.py            # about 30 s; prints the report and writes sim_report.md
python pip_sim.py --search   # optional: CMA-ES search for a scripted roll (about 15 min on 3 cores)
```

## What the model is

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

## What it found (short version)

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

## Limits of this check

- 2-D only, and contact uses boxes in place of the real shells.
- Servo models are linear, with no backlash, deadband, compliance or control delay.  Real 9 g
  servos are noisier and less precise than this, so treat the margins as best cases.
- A learned policy in a full 3-D model would do better than any script here.  That model, an
  MJCF of all 16 joints made from the Blender model, is the next step.
