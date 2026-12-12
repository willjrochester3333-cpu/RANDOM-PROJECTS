"""
poses.py - named poses and gestures for PIP's upper body (and a few whole-body ones).

Gestures are short keyframe clips: lists of (seconds, {joint: degrees}).  The upper-body ones
(neck, head, jaw, arms) play over whatever the legs are doing; the walking models were trained
with random head and arm movements so they can keep their balance while PIP gestures.
Whole-body poses (sit, bow) take the legs too and are only used while standing still.
"""
UPPER = ["neck_pitch", "head_pitch", "head_yaw", "jaw", "arm.L", "arm.R"]
REST_UPPER = {"neck_pitch": 0.0, "head_pitch": 0.0, "head_yaw": 0.0, "jaw": 0.0, "arm.L": 0.0, "arm.R": 0.0}

GESTURES = {
    "bob":        [(0.25, {"neck_pitch": 8, "head_pitch": -6}), (0.25, {"neck_pitch": -2, "head_pitch": 4})] * 2,
    "bounce":     [(0.15, {"arm.L": 50, "arm.R": 50, "head_pitch": -8}), (0.15, {"arm.L": 20, "arm.R": 20, "head_pitch": 4})] * 3,
    "hug":        [(0.5, {"arm.L": 110, "arm.R": 110, "head_pitch": -6}), (1.0, {"arm.L": 110, "arm.R": 110, "head_yaw": 10}),
                   (0.6, {"arm.L": 0, "arm.R": 0, "head_yaw": 0})],
    "head_tilt":  [(0.4, {"head_yaw": 18, "head_pitch": -10}), (1.2, {"head_yaw": 18, "head_pitch": -10}),
                   (0.4, {"head_yaw": 0, "head_pitch": 0})],
    "startle":    [(0.12, {"arm.L": 120, "arm.R": 120, "neck_pitch": -10, "jaw": 20}), (0.6, {"arm.L": 120, "arm.R": 120, "jaw": 10}),
                   (0.5, {"arm.L": 0, "arm.R": 0, "neck_pitch": 0, "jaw": 0})],
    "fist_pump":  [(0.25, {"arm.R": 140}), (0.2, {"arm.R": 100}), (0.2, {"arm.R": 140}), (0.4, {"arm.R": 0})],
    "wiggle":     [(0.2, {"head_yaw": 20, "arm.L": 40}), (0.2, {"head_yaw": -20, "arm.R": 40, "arm.L": 0})] * 3
                  + [(0.3, {"head_yaw": 0, "arm.L": 0, "arm.R": 0})],
    "idle_sway":  [(1.5, {"head_yaw": 10, "head_pitch": 3}), (1.5, {"head_yaw": -8, "head_pitch": -2}), (1.0, {"head_yaw": 0, "head_pitch": 0})],
    "droop":      [(1.5, {"neck_pitch": 20, "head_pitch": 25}), (2.0, {"neck_pitch": 22, "head_pitch": 28}),
                   (1.0, {"neck_pitch": 0, "head_pitch": 0})],
    "lean_in":    [(0.4, {"neck_pitch": 15, "head_pitch": -12}), (1.5, {"neck_pitch": 15, "head_pitch": -12}),
                   (0.5, {"neck_pitch": 0, "head_pitch": 0})],
    "cover_face": [(0.3, {"arm.L": 130, "arm.R": 130, "head_yaw": 25, "head_pitch": 15}), (1.2, {"arm.L": 130, "arm.R": 130, "head_yaw": 25}),
                   (0.5, {"arm.L": 0, "arm.R": 0, "head_yaw": 0, "head_pitch": 0})],
    "wave":       [(0.3, {"arm.L": 140})] + [(0.2, {"arm.L": 110}), (0.2, {"arm.L": 145})] * 3 + [(0.4, {"arm.L": 0})],
    "nod":        [(0.2, {"head_pitch": 15}), (0.2, {"head_pitch": -5})] * 2 + [(0.2, {"head_pitch": 0})],
    "shake":      [(0.18, {"head_yaw": 25}), (0.18, {"head_yaw": -25})] * 2 + [(0.2, {"head_yaw": 0})],
    # a slow scan high then low.  head_pitch and neck_pitch below 0 look up: grown-ups' faces are
    # 30-40 degrees up from PIP's eye; toys on the floor half a metre away are 20-40 degrees down,
    # below the camera's view when PIP looks straight ahead.  Slow enough for the detectors to
    # see each thing in two or three pictures as the head sweeps past.
    "look_around": [(0.6, {"head_yaw": 45}), (0.5, {"head_yaw": 45, "head_pitch": -25, "neck_pitch": -8}),
                    (2.4, {"head_yaw": -45, "head_pitch": -25, "neck_pitch": -8}),
                    (0.6, {"head_yaw": -45, "head_pitch": 22, "neck_pitch": 6}),
                    (2.6, {"head_yaw": 45, "head_pitch": 22, "neck_pitch": 6}),
                    (0.7, {"head_yaw": 0, "head_pitch": 0, "neck_pitch": 0})],
    "look_up":    [(0.5, {"head_pitch": -28, "neck_pitch": -10}), (1.2, {"head_pitch": -28, "neck_pitch": -10}),
                   (0.5, {"head_pitch": 0, "neck_pitch": 0})],
    "talk":       [(0.1, {"jaw": 18}), (0.1, {"jaw": 4})] * 3 + [(0.1, {"jaw": 0})],
}
# whole-body poses (legs too), only while standing still.  (Sitting isn't a fixed pose: it is a
# crouch with the balance loop running - see controller.load_sit and train/tune_poses.py.)
BODY_POSES = {
    "tuck": {"neck_pitch": 90, "head_pitch": 55, "arm": 30},           # protects the head in a fall
    "bow": {"hip_pitch": -20, "neck_pitch": 35, "head_pitch": 20},
}


class Clip:
    """plays a gesture: call at(t) for the pose at time t (s) since it started"""

    def __init__(self, frames, start_pose):
        self.frames = frames
        self.keys = []
        prev = dict(start_pose)
        t = 0.0
        for secs, pose in frames:
            nxt = dict(prev)
            nxt.update(pose)
            self.keys.append((t, t + secs, prev, nxt))
            prev = nxt
            t += secs
        self.duration = t
        self.end = prev

    def at(self, t):
        for t0, t1, a, b in self.keys:
            if t <= t1:
                u = 0.0 if t1 <= t0 else (t - t0) / (t1 - t0)
                u = u * u * (3 - 2 * u)                    # ease in and out
                return {j: a.get(j, 0.0) + (b.get(j, 0.0) - a.get(j, 0.0)) * u for j in set(a) | set(b)}
        return dict(self.end)
