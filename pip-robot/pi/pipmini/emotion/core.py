"""
core.py - PIP's feelings: rich, changeable and always cheerful underneath.

Four layers, each slower than the one before:

1. Emotions (seconds to a minute).  Thirteen feelings, each with an intensity that jumps when
   something happens and fades on its own: joy, excited, love, curious, surprised, proud,
   playful, content, sleepy, concerned, embarrassed, determined and listening.  Every one of
   them is a positive or warm feeling (pleasure above zero in PAD space, below).
2. Drives (minutes to hours).  Needs that build up and get satisfied: energy, company,
   novelty, play and comfort.  An unmet need nudges the feelings (lonely -> wants to play,
   tired -> sleepy) and steers what PIP does next.
3. Mood (minutes to hours).  A slow average of how PIP has been feeling, always drawn back to
   a happy resting point.
4. Personality (fixed).  Very outgoing, warm and curious, and almost impossible to upset.

How PIP stays cheerful (the "cheerful reappraisal"): each event is first appraised the way a
person might feel it, which can include fear, sadness or frustration.  Before it becomes a
feeling, PIP reframes it, the way a relentlessly upbeat friend does:
    fear        -> surprised, then embarrassed ("oopsie!") and determined
    sadness     -> concerned and loving ("aww, see you soon!")
    frustration -> determined and playful ("silly wall!")
    pain        -> surprised and embarrassed
    loneliness  -> playful (goes looking for company) and a bit sleepy
    boredom     -> curious and playful
Because only positive feelings exist, overall pleasure is a weighted average of positive
numbers and can never drop below the lowest of them; a hard floor (CHEER_FLOOR) backs that up.

Overall feeling is a point in PAD space (pleasure, arousal, dominance; Mehrabian), mixed from
the active feelings and the mood.  The strongest feeling, with some stickiness so it doesn't
flicker, is what PIP shows (expression.py).
"""
import json
import math
import os
import time

from .. import config as C

EMOTIONS = ["joy", "excited", "love", "curious", "surprised", "proud", "playful", "content",
            "sleepy", "concerned", "embarrassed", "determined", "listening"]

# pleasure, arousal, dominance of each feeling (-1..1); pleasure is always above zero
PAD = {
    "joy": (0.80, 0.50, 0.40), "excited": (0.80, 0.90, 0.50), "love": (0.90, 0.30, 0.20),
    "curious": (0.55, 0.60, 0.30), "surprised": (0.40, 0.90, 0.00), "proud": (0.80, 0.50, 0.80),
    "playful": (0.80, 0.70, 0.50), "content": (0.60, -0.30, 0.30), "sleepy": (0.40, -0.80, 0.00),
    "concerned": (0.30, 0.20, 0.10), "embarrassed": (0.30, 0.50, -0.20),
    "determined": (0.45, 0.60, 0.70), "listening": (0.50, 0.30, 0.20),
}
CHEER_FLOOR = 0.25                 # overall pleasure never goes below this
MOOD_HOME = (0.60, 0.10, 0.30)     # where the mood rests

# how raw human-style feelings are reframed into PIP's cheerful ones
REAPPRAISE = {
    "fear": {"surprised": 0.6, "embarrassed": 0.3, "determined": 0.3},
    "sadness": {"concerned": 0.5, "love": 0.4, "content": 0.2},
    "frustration": {"determined": 0.6, "playful": 0.3},
    "pain": {"surprised": 0.5, "embarrassed": 0.5},
    "loneliness": {"playful": 0.4, "love": 0.2, "sleepy": 0.2},
    "boredom": {"curious": 0.5, "playful": 0.4},
    "shame": {"embarrassed": 0.6, "love": 0.3},
}

# events: what PIP's senses report, appraised as feelings (raw ones get reframed) and their
# effect on the drives.  "person" events grow with how well PIP knows that person.
EVENTS = {
    # people
    "face_seen":      dict(feel={"joy": 0.5, "surprised": 0.2}, drives={"company": 0.15}, person=True),
    "face_lost":      dict(feel={"sadness": 0.2}),
    "wake_word":      dict(feel={"listening": 0.9, "joy": 0.3}, drives={"company": 0.05}),
    "spoken_to":      dict(feel={"listening": 0.5, "joy": 0.2}, drives={"company": 0.1}, person=True),
    "praise":         dict(feel={"proud": 0.7, "love": 0.6, "joy": 0.5}, drives={"company": 0.1}, person=True),
    "scold":          dict(feel={"shame": 0.6, "sadness": 0.3}),
    "greeting":       dict(feel={"joy": 0.7, "love": 0.4, "excited": 0.3}, drives={"company": 0.2}, person=True),
    "goodbye":        dict(feel={"sadness": 0.6, "love": 0.4}),
    "user_sad":       dict(feel={"concerned": 0.8, "love": 0.5}),
    "user_happy":     dict(feel={"joy": 0.7, "playful": 0.3}),
    "joke":           dict(feel={"joy": 0.8, "playful": 0.5}),
    "question":       dict(feel={"curious": 0.4, "listening": 0.5}),
    "petted":         dict(feel={"love": 0.8, "content": 0.5}, drives={"company": 0.2, "comfort": 0.2}, person=True),
    "picked_up":      dict(feel={"surprised": 0.5, "excited": 0.6}, drives={"company": 0.1}),
    "put_down":       dict(feel={"content": 0.4}, drives={"comfort": 0.1}),
    # body and world
    "fell":           dict(feel={"fear": 0.8, "pain": 0.3}, drives={"comfort": -0.4, "energy": -0.03}),
    "stuck":          dict(feel={"frustration": 0.7, "loneliness": 0.2}),
    "helped_up":      dict(feel={"love": 0.8, "joy": 0.6, "proud": 0.2}, drives={"comfort": 0.3, "company": 0.2}),
    "bumped":         dict(feel={"pain": 0.3, "frustration": 0.2}),
    "loud_noise":     dict(feel={"fear": 0.6, "surprised": 0.4}),
    "music":          dict(feel={"playful": 0.6, "excited": 0.5, "joy": 0.4}, drives={"play": 0.1}),
    "dark":           dict(feel={"sleepy": 0.4}, drives={"energy": -0.03}),
    "light":          dict(feel={"joy": 0.2, "curious": 0.1}),
    "battery_low":    dict(feel={"sleepy": 0.8}, drives={"energy": -0.2}),
    "charging":       dict(feel={"content": 0.5}),
    # things
    "toy_seen":       dict(feel={"excited": 0.7, "playful": 0.7}, drives={"novelty": 0.1, "play": 0.15}),
    "new_object":     dict(feel={"curious": 0.8, "surprised": 0.2}, drives={"novelty": 0.25}),
    "object_learned": dict(feel={"proud": 0.6, "joy": 0.5}, drives={"novelty": 0.1}),
    "obstacle":       dict(feel={"curious": 0.4, "frustration": 0.1}),
    "task_done":      dict(feel={"proud": 0.6, "joy": 0.4}),
    "task_failed":    dict(feel={"frustration": 0.5, "shame": 0.2}),
    "played":         dict(feel={"playful": 0.6, "joy": 0.6, "excited": 0.3}, drives={"play": 0.3, "company": 0.1}),
}

# drives: (level at start, change per minute when nothing happens, what an unmet need feels like)
DRIVES = {
    "energy": (1.0, -0.004, {"sleepy": 0.5}),
    "company": (0.6, -0.02, {"loneliness": 0.25}),
    "novelty": (0.6, -0.02, {"boredom": 0.25}),
    "play": (0.6, -0.015, {"playful": 0.25}),
    "comfort": (1.0, 0.05, {"fear": 0.15}),
}

# tunable dynamics (train/tune_emotions.py writes better ones to models/emotion.json)
DEFAULTS = dict(
    tau=dict(joy=25, excited=12, love=40, curious=20, surprised=3, proud=20, playful=30,
             content=90, sleepy=120, concerned=25, embarrassed=8, determined=20, listening=10),
    gain=1.0, drive_gain=0.6, content_base=0.25, mood_tau=600.0, mood_pull=0.15,
    stick=0.12, min_hold=1.5, habituate=0.6, habit_tau=240.0, familiar_rate=0.05,
)
PARAM_FILE = os.path.join(C.MODELS, "emotion.json")


def load_params(path=PARAM_FILE):
    p = json.loads(json.dumps(DEFAULTS))
    if path and os.path.exists(path):
        with open(path) as f:
            saved = json.load(f).get("params", {})
        for k, v in saved.items():
            if isinstance(v, dict):
                p[k].update(v)
            else:
                p[k] = v
    return p


class Emotions:
    """PIP's feelings.  Call event(name) when something happens and update(dt) every tick."""

    def __init__(self, params=None, clock=time.monotonic):
        self.p = load_params() if params is None else params
        self.clock = clock
        self.level = {e: 0.0 for e in EMOTIONS}
        self.level["content"] = self.p["content_base"]
        self.drive = {d: v[0] for d, v in DRIVES.items()}
        self.mood = list(MOOD_HOME)
        self.habit = {}                       # event -> how worn out it is (1 = fresh)
        self.familiar = {}                    # person -> 0..1
        self.shown, self.shown_since = "content", 0.0
        self.t = 0.0
        self.recent = []                      # (time, event, person) for chat context

    # ------------------------------------------------------------ input
    def event(self, name, strength=1.0, person=None):
        """something happened: appraise it, reframe it cheerfully, feel it"""
        ev = EVENTS[name]
        h = self.habit.get(name, 1.0)
        self.habit[name] = h * self.p["habituate"]
        k = strength * h * self.p["gain"]
        if person is not None and ev.get("person"):
            fam = self.familiar.get(person, 0.0)
            self.familiar[person] = min(1.0, fam + self.p["familiar_rate"])
            if fam > 0.3:                     # a friend: extra warmth
                self._feel({"love": 0.4 * fam}, k)
        self._feel(ev["feel"], k)
        for d, v in ev.get("drives", {}).items():
            self.drive[d] = min(1.0, max(0.0, self.drive[d] + v * strength))
        self.recent.append((self.t, name, person))
        self.recent = self.recent[-20:]

    def _feel(self, feel, k):
        for f, v in feel.items():
            if f in REAPPRAISE:               # the cheerful reframing
                for g, w in REAPPRAISE[f].items():
                    self._bump(g, v * w * k)
            else:
                self._bump(f, v * k)

    def _bump(self, e, amount):
        if amount > 0:
            self.level[e] = min(1.0, self.level[e] + amount * (1.0 - self.level[e]))

    def set_drive(self, name, value):
        self.drive[name] = min(1.0, max(0.0, value))

    # ------------------------------------------------------------ dynamics
    def update(self, dt):
        p = self.p
        self.t += dt
        for e in EMOTIONS:
            self.level[e] *= math.exp(-dt / p["tau"][e])
        # content is the resting feeling: it creeps back when nothing else is going on
        busy = sum(v for e, v in self.level.items() if e != "content")
        target = p["content_base"] * (1.0 - min(1.0, busy))
        if target > self.level["content"]:
            self.level["content"] += (target - self.level["content"]) * min(1.0, dt / 20.0)
        # drives drift and unmet needs nudge the feelings
        for d, (_, rate, need) in DRIVES.items():
            self.drive[d] = min(1.0, max(0.0, self.drive[d] + rate * dt / 60.0))
            lack = max(0.0, 0.5 - self.drive[d]) * 2.0          # 0 when at least half full
            if lack > 0:
                self._feel(need, lack * p["drive_gain"] * dt / 10.0)
        # habituation wears off
        for k in list(self.habit):
            self.habit[k] = 1.0 - (1.0 - self.habit[k]) * math.exp(-dt / p["habit_tau"])
        # mood: pulled by how PIP feels now, and always back towards its happy home
        now = self.pad(include_mood=False)
        a = min(1.0, dt / p["mood_tau"])
        for i in range(3):
            self.mood[i] += a * (p["mood_pull"] * (now[i] - self.mood[i]) * 10.0 + (MOOD_HOME[i] - self.mood[i]))
        self.mood[0] = max(self.mood[0], CHEER_FLOOR)
        self._choose_shown()

    def _choose_shown(self):
        best = max(EMOTIONS, key=lambda e: self.level[e])
        cur = self.shown
        held = self.t - self.shown_since
        if best != cur and (self.level[best] > self.level[cur] + self.p["stick"] or
                            (held > self.p["min_hold"] and self.level[best] > self.level[cur] * 1.25)):
            self.shown, self.shown_since = best, self.t

    # ------------------------------------------------------------ output
    def pad(self, include_mood=True):
        """overall (pleasure, arousal, dominance)"""
        w = dict(self.level)
        tot = sum(w.values())
        mw = 0.5 if include_mood else 0.0
        if tot + mw < 1e-6:
            return tuple(MOOD_HOME)
        out = []
        for i in range(3):
            v = sum(w[e] * PAD[e][i] for e in EMOTIONS) + mw * self.mood[i]
            out.append(v / (tot + mw))
        out[0] = max(out[0], CHEER_FLOOR)
        return tuple(out)

    def dominant(self):
        """(feeling shown, its intensity)"""
        return self.shown, self.level[self.shown]

    def needs(self):
        """drives sorted by how much they need attention (most urgent first)"""
        return sorted(self.drive.items(), key=lambda kv: kv[1])

    def describe(self):
        """a short sentence for the chat model: how PIP feels and why"""
        e, v = self.dominant()
        why = [n for _, n, _ in self.recent[-3:]]
        strength = "a little" if v < 0.3 else "quite" if v < 0.6 else "really"
        return f"PIP feels {strength} {e}" + (f" (recently: {', '.join(why)})" if why else "")

    def snapshot(self):
        return dict(t=round(self.t, 2), shown=self.shown, level={k: round(v, 3) for k, v in self.level.items()},
                    drive={k: round(v, 3) for k, v in self.drive.items()},
                    pad=[round(x, 3) for x in self.pad()], mood=[round(x, 3) for x in self.mood])
