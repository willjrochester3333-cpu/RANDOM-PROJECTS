"""
wakeword.py - hear "hey PIP" in the microphone stream.

Two models, used together:
- "cnn": a small convolutional network over the last second of sound (log-mel spectrogram),
  trained only on simulated voices in simulated rooms (train/train_wakeword.py).  Weights in
  models/wakeword_cnn.npz, run with plain NumPy.
- "templates": your own voice.  `python3 -m pipmini.tools.enroll` records you saying
  "hey PIP" a few times; new sound is compared with those recordings by dynamic time warping
  (DTW) on cepstral features.  No training needed, and it suits your voice and room exactly.

Either one firing wakes PIP (the templates catch the person it knows best; the network
catches everyone else).  Detections need two windows in a row, then PIP ignores the wake word
for 1.5 s.
"""
import json
import os

import numpy as np

from .. import config as C
from .features import RATE, logmel, normalise, mfcc

CNN_FILE = os.path.join(C.MODELS, "wakeword_cnn.npz")
TEMPLATE_FILE = os.path.expanduser("~/.config/pipmini/wakeword_templates.npz")
WINDOW_S, HOP_S = 1.0, 0.1


# ------------------------------------------------------------------ NumPy CNN
def conv3x3(x, w, b):
    """x: (C, H, W); w: (Cout, C, 3, 3); same padding"""
    c, h, wd = x.shape
    xp = np.pad(x, ((0, 0), (1, 1), (1, 1)))
    s = xp.strides
    patches = np.lib.stride_tricks.as_strided(xp, (c, 3, 3, h, wd), (s[0], s[1], s[2], s[1], s[2]))
    cols = patches.reshape(c * 9, h * wd)
    out = w.reshape(w.shape[0], -1) @ cols + b[:, None]
    return out.reshape(w.shape[0], h, wd)


def maxpool2(x):
    c, h, w = x.shape
    h2, w2 = h // 2, w // 2
    return x[:, :h2 * 2, :w2 * 2].reshape(c, h2, 2, w2, 2).max(axis=(2, 4))


class CNN:
    def __init__(self, path=CNN_FILE):
        z = np.load(path)
        self.p = {k: z[k] for k in z.files}
        self.threshold = float(self.p.get("threshold", 0.5))

    def prob(self, feat):
        """feat: (frames, 40) normalised log-mel of one window -> P(wake word)"""
        p = self.p
        x = feat[None, :, :].astype(np.float32)
        x = maxpool2(np.maximum(conv3x3(x, p["c1w"], p["c1b"]), 0))
        x = maxpool2(np.maximum(conv3x3(x, p["c2w"], p["c2b"]), 0))
        x = np.maximum(conv3x3(x, p["c3w"], p["c3b"]), 0).mean(axis=(1, 2))
        z = float(x @ p["fw"] + p["fb"])
        return 1.0 / (1.0 + np.exp(-z))


# ------------------------------------------------------------------ your own voice: DTW
def dtw(a, b, band=0.3):
    """distance between two feature sequences (frames, d), normalised by path length"""
    n, m = len(a), len(b)
    w = max(int(band * max(n, m)), abs(n - m) + 1)
    cost = np.full((n + 1, m + 1), np.inf)
    cost[0, 0] = 0.0
    d = np.sqrt(((a[:, None, :] - b[None, :, :]) ** 2).sum(-1))
    for i in range(1, n + 1):
        lo, hi = max(1, i - w), min(m, i + w)
        for j in range(lo, hi + 1):
            cost[i, j] = d[i - 1, j - 1] + min(cost[i - 1, j], cost[i, j - 1], cost[i - 1, j - 1])
    return cost[n, m] / (n + m)


def speech_part(feat, margin=3):
    """frames of the window that hold the loudest stretch of sound"""
    e = feat.max(axis=1)
    thr = e.min() + 0.5 * (e.max() - e.min())
    idx = np.where(e > thr)[0]
    if len(idx) == 0:
        return feat
    return feat[max(0, idx[0] - margin):idx[-1] + 1 + margin]


class Templates:
    def __init__(self, path=TEMPLATE_FILE):
        self.items, self.threshold = [], None
        if path and os.path.exists(path):
            z = np.load(path, allow_pickle=False)
            self.items = [z[k] for k in sorted(z.files) if k.startswith("tpl_")]
            self.threshold = float(z["threshold"])

    def add(self, window_audio):
        f = mfcc(normalise(logmel(window_audio)))
        self.items.append(speech_part(f))

    def distance(self, feat_norm):
        if not self.items:
            return np.inf
        q = speech_part(mfcc(feat_norm))
        return min(dtw(q, t) for t in self.items)

    def save(self, path=TEMPLATE_FILE):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        np.savez(path, threshold=self.threshold, **{f"tpl_{i:02d}": t for i, t in enumerate(self.items)})


# ------------------------------------------------------------------ streaming detector
class WakeWord:
    def __init__(self, use=("cnn", "templates"), cnn_path=CNN_FILE, template_path=TEMPLATE_FILE):
        self.cnn = CNN(cnn_path) if "cnn" in use and cnn_path and os.path.exists(cnn_path) else None
        self.tpl = Templates(template_path) if "templates" in use else None
        if self.tpl is not None and not self.tpl.items:
            self.tpl = None
        self.buf = np.zeros(int(WINDOW_S * RATE), np.float32)
        self.since_hop = 0
        self.streak = 0
        self.cooldown = 0.0
        self.last_prob = 0.0

    def available(self):
        return self.cnn is not None or self.tpl is not None

    def feed(self, block):
        """add microphone samples; returns True when "hey PIP" was just heard"""
        block = np.asarray(block, np.float32)
        n = len(block)
        self.buf = np.concatenate([self.buf[n:], block]) if n < len(self.buf) else block[-len(self.buf):]
        self.since_hop += n
        self.cooldown = max(0.0, self.cooldown - n / RATE)
        fired = False
        while self.since_hop >= int(HOP_S * RATE):
            self.since_hop -= int(HOP_S * RATE)
            fired = self._check() or fired
        return fired

    def _check(self):
        if self.cooldown > 0 or np.abs(self.buf).max() < 0.01:
            self.streak = 0
            return False
        feat = normalise(logmel(self.buf))
        hit = False
        if self.cnn is not None:
            self.last_prob = self.cnn.prob(feat)
            hit = self.last_prob > self.cnn.threshold
        if not hit and self.tpl is not None:
            hit = self.tpl.distance(feat) < self.tpl.threshold
        self.streak = self.streak + 1 if hit else 0
        if self.streak >= 2:
            self.streak, self.cooldown = 0, 1.5
            return True
        return False
