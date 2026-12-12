"""
world.py - the blackboard: what PIP currently knows about itself and its surroundings.

Vision, voice and motion write here; the behaviour engine and the emotions read it.
"""
import time
from dataclasses import dataclass, field


@dataclass
class Face:
    person: object            # id from the face tracker (or a learned name)
    yaw: float                # degrees right (+) / left (-) of where the head points
    pitch: float              # degrees up (+)
    size: float               # face width / image width (bigger = nearer)
    name: str = ""
    body_yaw: float = None    # degrees right of the body (head turn included), from the tracker
    body_pitch: float = None  # degrees up from the body


@dataclass
class Thing:
    label: str
    yaw: float
    pitch: float
    score: float
    distance: float = None    # metres, from the laser when it was measured
    body_yaw: float = None    # degrees right of the body when it was seen (head turn included)
    body_pitch: float = None  # degrees up from the body
    age: float = 0.0          # seconds since it was last in the picture (kept a moment when missed)


@dataclass
class Heard:
    text: str
    intent: str
    slots: dict
    confidence: float
    t: float
    fit: float = None         # how well the words fit the sound (PocketSphinx check), None if unknown
    sure: bool = True         # False: probably misheard, ask again rather than act on it


@dataclass
class World:
    t: float = 0.0
    faces: list = field(default_factory=list)
    things: list = field(default_factory=list)
    light: float = 0.5               # 0 dark .. 1 bright
    motion: float = 0.0              # how much moved in view (0..1)
    loud: bool = False
    sonar: float = None              # metres ahead of the chest (nearest thing in a 30 degree cone)
    sonar_steady: float = None       # the larger of the last two readings: one stray echo can't stop PIP
    laser: float = None              # metres straight ahead of the eye
    heard: Heard = None              # last thing said to PIP (cleared once handled)
    body: str = "stand"              # motion mode
    speaking: bool = False
    head_yaw: float = 0.0            # where the head points now: degrees right of the body
    head_pitch: float = 0.0          # degrees up
    ahead: float = None              # metres straight ahead (laser and sonar together)
    names: dict = field(default_factory=dict)   # person id -> name
    last_face_t: float = -1e9        # vision's clock: when a face was last in view
    last_face_seen: float = -1e9     # the brain's clock (world.t): the same, for behaviours
    glimpse: object = None           # (degrees right, up of the body) of a face seen only once, or None
    started: float = field(default_factory=time.monotonic)

    def nearest_face(self):
        return max(self.faces, key=lambda f: f.size) if self.faces else None

    def best_thing(self, label=None):
        cands = [t for t in self.things if label is None or t.label == label]
        return max(cands, key=lambda t: t.score) if cands else None
