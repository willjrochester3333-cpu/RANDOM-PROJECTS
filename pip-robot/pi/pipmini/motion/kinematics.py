"""
kinematics.py - where PIP's feet go for given joint angles, and the other way round.

The legs bend backwards like a bird's.  In the side view (the y-z plane, forward = -y) each leg
is two links: the thigh from the hip-pitch servo to the knee, then the shin from the knee to the
ankle.  The ankle servo keeps the sole parallel to the floor.  Same maths as Robot.leg_ik in
blender/build_pip.py, with the link lengths of sim/pip3d.xml.
"""
import math

from .. import config as C


def _ang(v):
    return math.atan2(v[1], v[0])


def _rot(v, a):
    c, s = math.cos(a), math.sin(a)
    return (v[0] * c - v[1] * s, v[0] * s + v[1] * c)


T0, S0 = C.THIGH, C.SHIN
L1, L2 = math.hypot(*T0), math.hypot(*S0)
REST = (T0[0] + S0[0], T0[1] + S0[1])        # ankle from hip pitch in the rest pose (y, z)


def leg_ik(fwd=0.0, up=0.0, torso_pitch=0.0):
    """joint angles (deg) that put the ankle `fwd` metres forward and `up` metres higher than
    its rest spot (relative to the hip, ground frame), sole flat.  torso_pitch: body lean
    forward (deg), absorbed at the hip so the leg keeps its place on the floor.
    Returns (hip_pitch, knee, ankle)."""
    ty, tz = REST[0] - fwd, REST[1] + up
    d = math.hypot(ty, tz)
    d = max(min(d, L1 + L2 - 1e-4), abs(L1 - L2) + 1e-4)
    cb = (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2)
    beta = math.acos(max(-1.0, min(1.0, cb)))
    knee = -beta - (_ang(S0) - _ang(T0))
    reach = (T0[0] + _rot(S0, knee)[0], T0[1] + _rot(S0, knee)[1])
    th = _ang((ty, tz)) - _ang(reach)
    return (math.degrees(th) - torso_pitch, math.degrees(knee), -(math.degrees(th) + math.degrees(knee)))


def leg_fk(hip_pitch, knee, torso_pitch=0.0):
    """ankle offset (fwd, up) from its rest spot for given angles (deg); inverse of leg_ik"""
    th = math.radians(hip_pitch + torso_pitch)
    k = math.radians(knee)
    a = _rot(T0, th)
    b = _rot(_rot(S0, k), th)
    y, z = a[0] + b[0], a[1] + b[1]
    return (REST[0] - y, z - REST[1])
