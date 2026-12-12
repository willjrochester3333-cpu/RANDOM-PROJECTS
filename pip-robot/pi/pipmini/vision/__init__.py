"""
vision - what PIP's eye makes of the world

    scene.py     light level and events, movement (two models)
    faces.py     faces and cats (two models + tracker)
    objects.py   items: colour blobs (A), the toy-finding network (B), things you teach it (C)
    depth.py     laser distance (pair A, triple B) and laser + ultrasonic fusion (C)

Vision (below) runs them at their own rates on the camera's frames and writes what it finds to
the world blackboard.
"""
import math
import os
import threading
import time

import numpy as np

from .. import config as C
from ..behaviour.world import Face, Thing


TOY_NAMES = frozenset(("ball", "duck", "teddy", "block", "car"))


def same_kind(a, b):
    """the same name, or both toys (the toy finder mixes up which toy more often than whether)"""
    return a == b or (a in TOY_NAMES and b in TOY_NAMES)


EYE_HEIGHT = {"stand": 0.27, "walk": 0.27, "sit": 0.23}     # metres, eye above the floor


class People:
    """face tracks come and go (a face turns away, PIP looks elsewhere); people stay.  A new
    track soon after someone was in view is taken to be the same person (PIP has no face
    recognition), so PIP doesn't greet the same friend again and again."""

    def __init__(self, same_s=45.0, same_place_deg=15.0):
        self.same_s, self.same_place = same_s, same_place_deg
        self.track_to = {}            # face track id -> person id
        self.last_seen = {}           # person id -> time
        self.last_body = {}           # person id -> (degrees right, up of the body) when last seen
        self.next = 1

    def who(self, track_id, now, body=None):
        pid = self.track_to.get(track_id)
        if pid is None and body is not None:
            # a second track in nearly the same direction moments later is the same face (the
            # head moved and the first track lost it), not a new friend
            near = [(math.hypot(b[0] - body[0], b[1] - body[1]), p) for p, b in self.last_body.items()
                    if now - self.last_seen[p] < 2.0]
            near = [x for x in near if x[0] < self.same_place]
            if near:
                pid = min(near)[1]
                self.track_to[track_id] = pid
        if pid is None:
            in_view = set(self.track_to[t] for t in self.track_to if t != track_id and
                          now - self.last_seen.get(self.track_to[t], -1e9) < 0.5)
            recent = [(t, p) for p, t in self.last_seen.items() if p not in in_view and now - t < self.same_s]
            if recent:
                pid = max(recent)[1]
            else:
                pid, self.next = self.next, self.next + 1
            self.track_to[track_id] = pid
        self.last_seen[pid] = now
        if body is not None:
            self.last_body[pid] = tuple(body)
        return pid


class Vision:
    """camera -> world: faces, things, light, movement, distance.  step() once per frame."""

    FACE_EVERY, ITEM_EVERY, LASER_EVERY = 0.15, 0.5, 1.0

    def __init__(self, robot, world, motion=None):
        self.robot, self.world, self.motion = robot, world, motion
        self.events = []
        self.lock = threading.Lock()
        from .scene import Scene
        self.scene = Scene("B")
        self.faces = None
        try:
            from .faces import Faces
            f = Faces()
            self.faces = f if f.available() else None
        except ImportError:
            self.faces = None
        self.finder = None
        from .objects import ItemFinder, ColourBlobs, TeachMe, MODEL_FILE
        if os.path.exists(MODEL_FILE):
            self.finder = ItemFinder()
        try:
            import cv2  # noqa: F401
            self.blobs = ColourBlobs()
        except ImportError:
            self.blobs = None
        self.teach = TeachMe(self.finder)
        from .depth import LaserRanger, RangeFusion
        self.ranger = LaserRanger()
        self.fusion = RangeFusion()
        self.frame = None
        self.feats = None
        self.laser_tries = self.laser_hits = 0
        self.people = People()
        self.candidates = []
        self.dets = []
        self.t_face = self.t_item = self.t_laser = -1e9
        self.timing = {}

    # -------------------------------------------------------------- per frame
    def _self_moving(self):
        m = self.motion
        if m is None:
            return False
        if m.mode not in ("stand", "sit"):
            return True                       # walking, rising, falling, being carried
        goal = m.look_goal or (0.0, 0.0)
        return m.clip is not None or abs(goal[0] - m.look[0]) > 2 or abs(goal[1] - m.look[1]) > 2

    def step(self, now=None):
        now = time.monotonic() if now is None else now
        cam = self.robot.camera
        img = cam.frame()
        if img is None:
            return
        meta = getattr(cam, "meta", None) or {}
        self.frame = img
        w = self.world
        t0 = time.perf_counter()
        moving = self._self_moving()
        steady = not moving and (self.motion is None or self.motion.mode in ("stand", "sit"))
        sc = self.scene.update(img, self_moving=moving, exposure_us=meta.get("ExposureTime"),
                               gain=meta.get("AnalogueGain"), steady=steady)
        self.timing["scene"] = time.perf_counter() - t0
        # 0.1 at the dark line (models/scene.json / calibration), 1.0 at 1.4 log units brighter
        # the room's light over the last few seconds, not this picture: a glance at a dark corner
        # or up at an unlit ceiling is not bedtime
        w.light = float(np.clip((sc["room_level"] - self.scene.light.dark_level) / 1.5 + 0.1, 0, 1))
        w.motion = sc["motion"].get("share", 0.0) if sc["motion"].get("moving") else 0.0
        for ev in sc["events"]:
            self.events.append({"lights_off": "dark", "dark": "dark", "lights_on": "light",
                                "bright": "light"}.get(ev, ev))
        if self.faces is not None and now - self.t_face >= self.FACE_EVERY:
            self.t_face = now
            t0 = time.perf_counter()
            head = self.motion.head_direction() if self.motion is not None else (w.head_yaw, w.head_pitch)
            tracks = self.faces.update(img, now, head=head)
            self.timing["faces"] = time.perf_counter() - t0
            tr = self.faces.tracker
            faces = []
            for t in tracks:
                right, up = tr.bearing(t)
                pid = self.people.who(t.id, now, body=t.body)
                faces.append(Face(person=pid, yaw=right, pitch=up, size=t.size / tr.w, name=w.names.get(pid, ""),
                                  body_yaw=t.body[0], body_pitch=t.body[1]))
            if faces:
                w.last_face_t = now
            w.faces = faces
            w.glimpse = None if faces else tr.glimpse(now)
        # more often while looking down at the floor, where the toys are
        item_every = self.ITEM_EVERY * (0.6 if self.motion is not None and self.motion.head_direction()[1] < -10 else 1.0)
        if now - self.t_item >= item_every:
            self.t_item = now
            t0 = time.perf_counter()
            self._items(img, now)
            self.timing["items"] = time.perf_counter() - t0
        self._sonar()
        if now - self.t_laser >= self.LASER_EVERY:
            self.t_laser = now
            self._range(now)

    def _sonar(self):
        """the ultrasonic sensor, every frame: it measures in the background, so reading it is free, and
        at walking speed a second between readings is too long"""
        sonar = getattr(self.robot, "sonar", None)
        s = sonar.read() if sonar is not None else None
        w = self.world
        prev, w.sonar = w.sonar, s
        w.sonar_steady = None if s is None or prev is None else max(s, prev)

    def _floor_distance(self, v_bottom):
        """how far away a thing on the floor is, from how low in the picture its bottom edge sits"""
        from .objects import floor_distance
        h = EYE_HEIGHT.get(self.world.body, EYE_HEIGHT["stand"])
        d = floor_distance(v_bottom, h, self.world.head_pitch)
        return None if d is None or d > 4.0 else round(d, 2)

    def _on_a_face(self, box, k):
        """a face is not a toy (the toy finder never saw people while it learned)"""
        if self.faces is None:
            return False
        cx, cy = (box[0] + box[2]) / 2 * k, (box[1] + box[3]) / 2 * k
        for t in self.faces.tracker.tracks:
            b = getattr(t, "raw", t.box)
            m = 0.25 * (b[2] - b[0])
            if b[0] - m <= cx <= b[2] + m and b[1] - m <= cy <= b[3] + m:
                return True
        return False

    def _confirm(self, things, now, tol=7.0, keep_s=1.6, remember_s=2.0):
        """only report what was seen twice near the same place (one odd frame is not a toy).
        Places are kept fixed to the room (body bearing minus how far PIP has turned, from the
        gyro), so turning the head or the body between looks doesn't matter.  The toy finder
        often calls the same toy by different toy names from frame to frame (teddy, car, ball),
        so any toy name matches any other and the name with the most votes is the one reported.
        A confirmed thing is remembered for a moment after it drops out of the picture (one
        missed frame should not end a game), with .age saying how long ago it was seen."""
        hy, hp = self.motion.head_direction() if self.motion is not None else (self.world.head_yaw,
                                                                               self.world.head_pitch)
        heading = float(getattr(self.motion, "heading", 0.0) or 0.0)
        for t in things:
            by, bp = hy + t.yaw, hp + t.pitch
            az = by - heading                           # fixed to the room
            match = None
            for c in self.candidates:
                if same_kind(c["label"], t.label) and abs(c["az"] - az) < tol and abs(c["bp"] - bp) < tol:
                    match = c
                    break
            if match is None:
                match = dict(label=t.label, hits=0, votes={})
                self.candidates.append(match)
            match["votes"][t.label] = match["votes"].get(t.label, 0.0) + t.score
            match["label"] = max(match["votes"], key=match["votes"].get)
            match.update(az=az, bp=bp, last=now, thing=t)
            match["hits"] += 1
        self.candidates = [c for c in self.candidates
                           if now - c["last"] <= (remember_s if c["hits"] >= 2 else keep_s)]
        kept = []
        for c in self.candidates:
            if c["hits"] < 2:
                continue
            t = c["thing"]
            t.label = c["label"]
            t.age = round(now - c["last"], 3)
            t.body_yaw, t.body_pitch = c["az"] + heading, c["bp"]
            t.yaw, t.pitch = t.body_yaw - hy, t.body_pitch - hp      # from where the head points now
            kept.append(t)
        return kept

    def _items(self, img, now=0.0):
        things = []
        if self.finder is not None:
            dets, feats = self.finder.detect(img, with_features=True)
            dets = [d for d in dets if not self._on_a_face(d["box"], img.shape[1] / 160.0)]
            with self.lock:
                self.dets, self.feats = dets, feats
            for d in dets:
                things.append(Thing(label=d["name"], yaw=d["right_deg"], pitch=d["up_deg"], score=d["score"],
                                    distance=self._floor_distance(d["box"][3])))
                if self.teach.vecs:
                    name, sim = self.teach.recognise(img, d["box"], feats, kind=d["cls"])
                    if name:
                        things.append(Thing(label=name, yaw=d["right_deg"], pitch=d["up_deg"], score=sim))
        elif self.blobs is not None:
            from .objects import bearing
            for b in self.blobs.find(img)[:4]:
                right, up = bearing(*b["centre"])
                shape = "ball" if b["round"] > 0.75 else "thing"
                things.append(Thing(label=f"{b['colour']} {shape}", yaw=right, pitch=up, score=0.5))
        self.world.things = self._confirm(things, now)

    def _grab(self, fresh=False):
        cam = self.robot.camera
        try:
            return cam.frame(fresh=True) if fresh else cam.frame()
        except TypeError:                       # a camera without the fresh option
            return cam.frame()

    def _range(self, now):
        """sonar every time; the laser only when nobody (person or cat) is in view and PIP is still"""
        s = self.world.sonar                        # read this frame by _sonar
        z = None
        laser = getattr(self.robot, "laser", None)
        nobody = self.faces is None or not self.faces.anyone(now)
        if laser is not None and nobody and not self._self_moving() and self.frame is not None:
            off1 = self._grab(fresh=True)
            if laser.pulse(0.05):
                on = self._grab(fresh=True)               # exposed while the dot is on
                time.sleep(0.06)
                off2 = self._grab(fresh=True)
                if off1 is not None and on is not None and off2 is not None:
                    z = self.ranger.measure(on, off1, off2)
                    self.laser_tries += 1
                    self.laser_hits += z is not None
        ahead, nearest = self.fusion.update(laser=z, sonar=s, dt=self.LASER_EVERY)
        w = self.world
        w.laser, w.sonar, w.ahead = z, s, ahead
        if z is not None:                       # the laser dot sits in the middle of the view
            for t in w.things:
                if abs(t.yaw) < 4 and abs(t.pitch) < 4:
                    t.distance = z

    # -------------------------------------------------------------- teach me (for the engine)
    def _centre_det(self):
        """(box, kind) of the detection nearest the middle of the view, or the middle of the view
        itself and no kind"""
        with self.lock:
            dets = list(self.dets)
        if dets:
            d = min(dets, key=lambda d: math.hypot(d["centre"][0] - 80, d["centre"][1] - 60))
            if math.hypot(d["centre"][0] - 80, d["centre"][1] - 60) < 40:
                return d["box"], d["cls"]
        return (50, 30, 110, 90), -1

    def _centre_box(self):
        return self._centre_det()[0]

    def recognise_centre(self):
        if self.frame is None:
            return None
        box, kind = self._centre_det()
        name, sim = self.teach.recognise(self.frame, box, None if self.finder is None else
                                         self.finder.run(self.frame)[3], kind=kind)
        if name:
            return name
        with self.lock:
            dets = list(self.dets)
        return dets[0]["name"] if dets else None

    def learn_centre(self, name, views=3, gap=0.4):
        """remember what is held up in front of PIP (a few views a little apart)"""
        ok = False
        for i in range(views):
            img = self.robot.camera.frame()
            if img is None:
                continue
            dets, feats = self.finder.detect(img, with_features=True) if self.finder is not None else ([], None)
            if self.finder is not None:
                with self.lock:
                    self.dets = dets
            box, kind = self._centre_det()
            self.teach.teach(name, img, box, feats, kind=kind)
            ok = True
            if i < views - 1:
                time.sleep(gap)
        if ok:
            self.teach.save()
        return ok

    def pop_events(self):
        ev, self.events = self.events, []
        return ev

    def run_forever(self, stop, fps=10.0):
        period = 1.0 / fps
        while not stop.is_set():
            t = time.monotonic()
            try:
                self.step(t)
            except Exception as e:          # one bad frame must not stop PIP seeing
                self.events.append(f"vision_error:{type(e).__name__}")
            time.sleep(max(0.0, period - (time.monotonic() - t)))
