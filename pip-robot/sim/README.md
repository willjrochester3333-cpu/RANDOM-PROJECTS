# PIP physics check

`pip_sim.py` is a quick, honest answer to "can PIP really walk, jump and somersault with
off-the-shelf servos?".  It writes [`sim_report.md`](sim_report.md).

```bash
pip install mujoco numpy
python pip_sim.py            # about 30 s; prints the report and writes sim_report.md
python pip_sim.py --search   # optional: CMA-ES search for a scripted roll (about 10 min on 3 cores)
```

## What the model is

- **Side view (2-D).** MuJoCo model in the sagittal plane: torso, neck, head, and one merged leg
  (thigh, shin, foot) carrying the mass and the torque of both legs.  Good for anything
  symmetric (standing, crouching, hopping, a straight forward roll); it cannot represent
  stepping, sideways tipping, or a shoulder roll.
- **Real geometry.** Joint positions come from `blender/build_pip.py` (bird-style legs: thigh
  58.6 mm, shin 61.6 mm, the knee behind the hip).  The leg IK is a port of `Robot.leg_ik` and
  gives the same angles.
- **Real masses.** The same component list as the BOM: 2.21 kg in total.
- **Real servo limits.** Each joint motor follows a DC-motor torque–speed line
  (`|τ| ≤ stall · (1 − |ω| / ω₀)` while driving).  STS3250: 4.9 N·m stall, 7.9 rad/s no-load.
  STS3215 (neck, or budget legs): 2.9 N·m, 4.7 rad/s.
- **Clearance limits instead of self-collision.** Every joint target is clipped by `feasible()` to
  what the Blender model can reach without parts colliding.  The limits were measured with
  `blender/check_clearance.py`:
  - the chin tuck (neck pitch plus head pitch) stops at 155°;
  - the legs fold to hip −95° and knee −65°;
  - with the chin tucked past 95° the legs cannot fold forward.

## What it found (short version)

| question | answer |
|---|---|
| Can the servos hold PIP up? | Easily. The worst case, a deep crouch on two feet, needs 4.5 kg·cm per knee servo: 28 % of the STS3250's rated torque. |
| Can PIP jump? | It can hop. The feet clear the floor by about 7 mm for about 30 ms (STS3250), or 4 mm (STS3215). Strong servos are slow: the knee limits how fast the hips can rise to about 0.4 m/s. |
| Aerial flip? | No. It would need a 25–50 cm jump, meaning take-off at 2–3 m/s. |
| Forward roll? | Not with a script in this 2-D model. The best tries turn the body 133°, but going over the head needs about 1.9 J more than lying face down. The real Microduck rolls with a learned 3-D policy, and PIP should too. See `docs/DESIGN.md`. |

The forward-roll search, for the record: a 19-parameter CMA-ES over a seven-phase script
(set, dive, over, fall, curl, rock, up) ran with two seeds.  Both converged at about 100° of
rotation.  The hand-written sequence in `ROLL_KEYS` (push with the legs, then lever with the
neck) does better at 133° but still falls back.  The energy table in the report explains why:
- **Within the clearance limits** (chin tuck at 155°), the centre of mass must rise to 209 mm to
  go over the head, higher than its 186 mm when standing.
- **With a 180° chin tuck**, which this design can't reach, it would only need 163 mm.

## Limits of this check

- 2-D only, and contact is box/capsule/ellipsoid approximations of the shells.
- Servo models are linear, with no backlash, compliance or bus latency.
- A learned policy in a full 3-D model will do better than any script here.  That model is the
  next step: an MJCF of all 17 joints, made from the Blender model.
