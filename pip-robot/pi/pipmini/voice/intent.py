"""
intent.py - what did they mean?  Turns the words from speech recognition into an intent
("walk_forward", "dance", "learn_object", ...) and its details (slots: a number, an object,
a person's name).

Two models:
- "rules": hand-written keyword patterns.  Predictable, but they miss new phrasings.
- "learned": a linear classifier over hashed word and letter n-grams (like fastText's
  features), trained on 30 000 generated phrasings with speech-recognition slips
  (train/train_intent.py).  Weights in models/intent.npz, run with plain NumPy.
The learned model decides; when it isn't sure, a clear keyword rule can still answer; "stop"
words always win (safety); anything else it isn't sure about becomes "chat", for a reply in
conversation instead of an action.
"""
import json
import os
import re
import zlib

import numpy as np

from .. import config as C

INTENT_FILE = os.path.join(C.MODELS, "intent.npz")
NBUCKETS = 1 << 15

NUMBER_WORDS = {"a": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
                "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "fifteen": 15, "twenty": 20,
                "thirty": 30, "forty": 40, "forty five": 45, "fifty": 50, "sixty": 60, "ninety": 90,
                "a hundred": 100, "a couple of": 2, "a couple": 2, "a few": 3, "several": 4}
FILLER = {"um", "uh", "er", "erm", "hmm", "so", "okay", "ok", "well", "like", "hey", "pip", "please"}


def normalise_text(text):
    t = text.lower()
    t = re.sub(r"[^a-z0-9' ]+", " ", t)
    t = t.replace("'", "")
    return re.sub(r"\s+", " ", t).strip()


def tokens(text):
    return normalise_text(text).split()


def ngram_ids(text):
    """hashed features: words, word pairs, and letter 3-5-grams of each word"""
    toks = [w for w in tokens(text) if w not in ("pip",)]
    feats = []
    for w in toks:
        feats.append("w:" + w)
        p = f"<{w}>"
        for n in (3, 4, 5):
            for i in range(len(p) - n + 1):
                feats.append("c:" + p[i:i + n])
    for a, b in zip(toks, toks[1:]):
        feats.append("b:" + a + "_" + b)
    if not toks:
        feats.append("empty")
    return [zlib.crc32(f.encode()) % NBUCKETS for f in feats]


def vector(text):
    ids = ngram_ids(text)
    v = {}
    for i in ids:
        v[i] = v.get(i, 0.0) + 1.0
    norm = np.sqrt(sum(x * x for x in v.values()))
    return {k: x / norm for k, x in v.items()}


# ------------------------------------------------------------------ slots
OBJECT_WORDS = ["ball", "cup", "mug", "toy", "book", "block", "bottle", "phone", "apple", "banana", "teddy",
                "duck", "remote", "shoe", "keys", "pen", "spoon", "hat", "sock", "car", "box", "plant",
                "glasses", "watch", "doll", "dinosaur", "orange", "biscuit", "cat", "dog"]


def slots(text, intent=None):
    t = normalise_text(text)
    out = {}
    m = re.search(r"\b(\d+)\b", t)
    if m:
        out["number"] = int(m.group(1))
    else:
        for w, v in sorted(NUMBER_WORDS.items(), key=lambda kv: -len(kv[0])):
            if re.search(rf"\b{w}\b(?= (steps?|degrees?|times?|metres?|meters?|centimetres?|paces?))", t):
                out["number"] = v
                break
    if re.search(r"\bleft\b", t):
        out["direction"] = "left"
    elif re.search(r"\bright\b", t):
        out["direction"] = "right"
    m = re.search(r"\b(?:my name is|im|i am|call me|its me) ([a-z]+)", t)
    if m and m.group(1) not in ("sad", "happy", "upset", "fine", "okay", "ok", "tired", "back", "home", "so",
                                "not", "feeling", "going", "leaving", "off", "lonely", "crying", "in", "a"):
        out["person"] = m.group(1).capitalize()
    m = re.search(r"\b(?:this is|its|thats|here is|meet|remember this|called) (?:a |an |my |the |your )?([a-z ]+?)$", t)
    if m and intent == "learn_object":
        name = m.group(1).strip()
        name = re.sub(r"\b(please|pip|now)\b", "", name).strip()
        if name:
            out["object"] = " ".join(name.split()[-2:])
    if "object" not in out:
        for w in OBJECT_WORDS:
            if re.search(rf"\b{w}s?\b", t):
                out["object"] = w
                break
    return out


# ------------------------------------------------------------------ model 1: rules
RULES = [
    ("stop", r"\b(stop|halt|freeze|stand still|dont move|hold on|wait|pause|stay)\b"),
    ("turn_left", r"\b(turn|go|rotate|spin|face) (to the )?left\b|\bleft turn\b"),
    ("turn_right", r"\b(turn|go|rotate|spin|face) (to the )?right\b|\bright turn\b"),
    ("walk_backward", r"\b(back up|go back|backwards?|reverse|step back)\b"),
    ("walk_forward", r"\b(walk|go|move|march) (forwards?|ahead|straight)\b|\bkeep walking\b|\bstart walking\b"),
    ("come_here", r"\bcome (here|to me|over|closer)\b|\bover here\b"),
    ("follow_me", r"\bfollow\b"),
    ("sit_down", r"\bsit\b|\btake a seat\b"),
    ("stand_up", r"\bstand up\b|\bget up\b|\bon your feet\b"),
    ("dance", r"\bdanc|\bboogie\b|\bmoves\b"),
    ("wave", r"\bwave\b"),
    ("learn_object", r"\b(this is|its|meet) (a|an|my) \w+|\bremember this\b"),
    ("what_is_this", r"\bwhat( is|s) (this|that)\b|\bwhat am i holding\b"),
    ("what_do_you_see", r"\bwhat (do|can) you see\b|\bwhat are you looking at\b"),
    ("find_object", r"\b(find|where is|wheres|look for|search for)\b"),
    ("how_far", r"\bhow (far|close)\b|\bdistance\b"),
    ("tell_joke", r"\bjoke|\bmake me laugh\b|\bfunny\b"),
    ("sing", r"\bsing\b|\bsong\b"),
    ("play", r"\bplay\b|\bgame\b|\bfetch\b"),
    ("go_to_sleep", r"\bsleep\b|\bbed\b|\bnap\b"),
    ("wake_up", r"\bwake\b|\brise and shine\b"),
    ("introduce", r"\bmy name is\b|\bcall me\b"),
    ("name", r"\bwhat( is|s) your name\b|\bwho are you\b"),
    ("how_are_you", r"\bhow are you\b|\bhows it going\b|\bhow do you feel\b"),
    ("user_sad", r"\b(im|i am|i feel|feeling) (sad|upset|down|lonely|unhappy|terrible)\b|\bbad day\b"),
    ("user_happy", r"\b(im|i am|i feel) (happy|great|excited)\b|\bgreat day\b"),
    ("time", r"\bwhat time\b|\bthe time\b"),
    ("thanks", r"\bthank|\bcheers\b"),
    ("praise", r"\bgood (job|boy|girl|duck)\b|\bwell done\b|\bclever\b|\bi love you\b|\bamazing\b"),
    ("scold", r"\bbad (robot|duck)\b|\bnaughty\b|\bdont do that\b"),
    ("goodbye", r"\bbye\b|\bsee you\b|\bgood ?night\b"),
    ("greeting", r"\b(hello|hi|hiya|good morning|good afternoon|good evening)\b"),
    ("look_at_me", r"\blook at me\b|\blook here\b"),
    ("nod", r"\bnod\b"),
    ("shake_head", r"\bshake your head\b"),
]


class RuleModel:
    def predict(self, text):
        t = normalise_text(text)
        for intent, pat in RULES:
            if re.search(pat, t):
                return intent, 0.9
        return "chat", 0.3


# ------------------------------------------------------------------ model 2: learned
class LearnedModel:
    def __init__(self, path=INTENT_FILE):
        z = np.load(path, allow_pickle=False)
        self.W = z["W"].astype(np.float32)          # (NBUCKETS, n_intents)
        self.b = z["b"].astype(np.float32)
        self.labels = [str(x) for x in z["labels"]]
        self.threshold = float(z["threshold"])

    def probs(self, text):
        v = vector(text)
        z = self.b.copy()
        for k, x in v.items():
            z += x * self.W[k]
        z -= z.max()
        p = np.exp(z)
        return p / p.sum()

    def predict(self, text):
        p = self.probs(text)
        i = int(np.argmax(p))
        return self.labels[i], float(p[i])


SAFETY = re.compile(r"\b(stop|halt|freeze|stand still|dont move)\b")


class Understander:
    """text -> (intent, slots, confidence)"""

    def __init__(self, model="auto", path=INTENT_FILE):
        self.learned = LearnedModel(path) if model in ("auto", "learned") and path and os.path.exists(path) else None
        self.rules = RuleModel()
        self.kind = "learned" if self.learned else "rules"

    def __call__(self, text):
        t = normalise_text(text)
        if not t:
            return "unknown", {}, 0.0
        if SAFETY.search(t) and len(t.split()) <= 4:
            return "stop", {}, 1.0
        if self.learned is not None:
            intent, conf = self.learned.predict(t)
            if conf < self.learned.threshold or intent == "chat":
                # not sure: a clear keyword rule may still know (both models together)
                r_intent, r_conf = self.rules.predict(t)
                intent, conf = (r_intent, 0.5) if r_intent != "chat" and conf < 0.8 else ("chat", conf)
        else:
            intent, conf = self.rules.predict(t)
        return intent, slots(t, intent), conf
