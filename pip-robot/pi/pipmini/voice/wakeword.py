"""
wakeword.py - hear "hey PIP" in the microphone stream.

Three models:
  A  "head"       openWakeWord's speech features (a network pre-trained on a large amount of real
                  speech; https://github.com/dscripka/openWakeWord) followed by a small network PIP
                  learned on thousands of simulated "hey PIP"s in simulated rooms
                  (train/train_wakeword.py).  The main model.
  B  "templates"  your own voice: a few recordings of you saying "hey PIP"
                  (`python3 -m pipmini.tools.enroll`), compared with what the microphone hears by
                  dynamic time warping on the same speech features.  Suits your voice and room.
  C  "cnn"        a small network trained from scratch on simulated voices only.  It copes badly
                  with voices it never heard, so it is only the fallback when onnxruntime or the
                  feature files are missing.

  D  "kws"        PocketSphinx keyword spotting for "hey pip" (its own phone models, trained on
                  real speech).  Too jumpy to trust alone, but a second opinion: when the head
                  is fairly sure (not sure enough on its own) and PocketSphinx heard the phrase at
                  the same moment, PIP wakes.  In the simulated rooms, on voices neither model
                  had heard, this caught 80% of wake words instead of 72%, with no extra false
                  wakes (train/test_wakeword_combo.py).

A or B (or A with D) firing wakes PIP.  After a wake PIP ignores the wake word for 1.5 s.

The two feature files (melspectrogram.onnx, embedding_model.onnx, openWakeWord v0.5.1 release,
CC BY-NC-SA 4.0) are fetched by pi/install.sh into models/oww/.
"""
import collections
import json
import os

import numpy as np

from .. import config as C
from .features import RATE, logmel, normalise

OWW_DIR = os.path.join(C.MODELS, "oww")
HEAD_FILE = os.path.join(C.MODELS, "wakeword_head.npz")
CNN_FILE = os.path.join(C.MODELS, "wakeword_cnn.npz")
TEMPLATE_FILE = os.path.join(C.USER_DIR, "wakeword_templates.npz")
CHUNK = 1280                  # 80 ms: one speech embedding per chunk
CONTEXT = 16                  # embeddings the head looks at (1.28 s)
COOLDOWN_S = 1.5


# ------------------------------------------------------------------ speech features
class SpeechFeatures:
    """16 kHz sound -> one 96-number speech embedding every 80 ms (openWakeWord's front end)"""

    def __init__(self, folder=OWW_DIR, threads=1):
        import onnxruntime as ort
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = threads
        opts.inter_op_num_threads = 1
        prov = ["CPUExecutionProvider"]
        self.mel = ort.InferenceSession(os.path.join(folder, "melspectrogram.onnx"), opts, providers=prov)
        self.emb = ort.InferenceSession(os.path.join(folder, "embedding_model.onnx"), opts, providers=prov)
        self.emb_in = self.emb.get_inputs()[0].name
        self.reset()

    @staticmethod
    def available(folder=OWW_DIR):
        try:
            import onnxruntime  # noqa: F401
        except ImportError:
            return False
        return all(os.path.exists(os.path.join(folder, f)) for f in ("melspectrogram.onnx", "embedding_model.onnx"))

    def reset(self):
        self.overlap = np.zeros(480, np.float32)
        self.pending = np.zeros(0, np.float32)
        self.melbuf = np.ones((76, 32), np.float32)

    def spectrogram(self, audio):
        """(n, samples) float sound in [-1, 1] -> (n, frames, 32)"""
        x = np.atleast_2d(np.asarray(audio, np.float32)) * 32767.0
        spec = self.mel.run(None, {"input": x})[0]          # (n, 1, frames, 32)
        return spec[:, 0] / 10.0 + 2.0

    def embed_windows(self, windows):
        """(k, 76, 32) mel windows -> (k, 96)"""
        out = []
        for i in range(0, len(windows), 256):
            w = np.asarray(windows[i:i + 256], np.float32)[..., None]
            out.append(self.emb.run(None, {self.emb_in: w})[0].reshape(len(w), 96))
        return np.concatenate(out) if out else np.zeros((0, 96), np.float32)

    def clips(self, audio):
        """(n, samples) equal-length clips -> (n, k, 96): an embedding every 80 ms"""
        spec = self.spectrogram(audio)
        starts = list(range(0, spec.shape[1] - 75, 8))
        wins = np.stack([spec[:, s:s + 76] for s in starts], 1)            # (n, k, 76, 32)
        e = self.embed_windows(wins.reshape(-1, 76, 32))
        return e.reshape(spec.shape[0], len(starts), 96)

    def feed(self, block):
        """streaming: add microphone samples (float, [-1, 1]); returns the new embeddings"""
        x = np.concatenate([self.pending, np.asarray(block, np.float32)])
        out = []
        while len(x) >= CHUNK:
            seg = np.concatenate([self.overlap, x[:CHUNK]])
            self.overlap = seg[-480:]
            x = x[CHUNK:]
            spec = self.spectrogram(seg[None])[0]                            # (8, 32)
            self.melbuf = np.concatenate([self.melbuf, spec])[-76:]
            out.append(self.embed_windows(self.melbuf[None])[0])
        self.pending = x
        return out


# ------------------------------------------------------------------ model A: the learned head
class Head:
    """a small network over the last 16 speech embeddings -> P("hey PIP" just said)"""

    def __init__(self, path=HEAD_FILE):
        z = np.load(path)
        self.p = {k: z[k] for k in z.files}
        self.threshold = float(self.p["threshold"])
        self.need = int(self.p["need"]) if "need" in self.p else 1
        self.rule = {}
        try:                          # the streaming rule chosen in simulation (may differ from the .npz)
            with open(os.path.splitext(path)[0] + ".json") as f:
                self.rule = json.load(f).get("stream_rule", {})
            self.threshold = float(self.rule.get("threshold", self.threshold))
            self.need = int(self.rule.get("need", self.need))
        except (OSError, ValueError):
            pass

    def prob(self, embs):
        """embs: (16, 96) or (n, 16, 96)"""
        p = self.p
        x = (np.asarray(embs, np.float32).reshape(-1, CONTEXT * 96) - p["mean"]) / p["std"]
        h = np.maximum(x @ p["w1"] + p["b1"], 0)
        h = np.maximum(h @ p["w2"] + p["b2"], 0)
        z = (h @ p["w3"] + p["b3"]).reshape(-1)
        out = 1.0 / (1.0 + np.exp(-np.clip(z, -60.0, 60.0)))
        return out if np.ndim(embs) == 3 else float(out[0])


# ------------------------------------------------------------------ model B: your own voice
def dtw(a, b, band=0.35):
    """cosine-distance dynamic time warping between (n, d) and (m, d), per step of the path"""
    a = a / (np.linalg.norm(a, axis=1, keepdims=True) + 1e-9)
    b = b / (np.linalg.norm(b, axis=1, keepdims=True) + 1e-9)
    d = 1.0 - a @ b.T
    n, m = d.shape
    w = max(int(band * max(n, m)), abs(n - m) + 1)
    cost = np.full((n + 1, m + 1), np.inf)
    cost[0, 0] = 0.0
    for i in range(1, n + 1):
        lo, hi = max(1, i - w), min(m, i + w)
        for j in range(lo, hi + 1):
            cost[i, j] = d[i - 1, j - 1] + min(cost[i - 1, j], cost[i, j - 1], cost[i - 1, j - 1])
    return float(cost[n, m] / (n + m))


class Templates:
    """recordings of the owner's "hey PIP", as embedding sequences"""
    DEFAULT_THRESHOLD = 0.2
    LENGTH = 10                               # embeddings kept per recording: the last 0.8 s

    def __init__(self, path=TEMPLATE_FILE):
        self.items, self.threshold = [], self.DEFAULT_THRESHOLD
        self.loose, self.assist = self.DEFAULT_THRESHOLD * 2, 0.5       # near match + the head half agreeing
        meta = os.path.join(C.MODELS, "wakeword_head.json")
        if os.path.exists(meta):
            m = json.load(open(meta))
            self.threshold = m.get("template_threshold", self.threshold)
            self.loose = m.get("template_loose", self.loose)
            self.assist = m.get("template_head_assist", self.assist)
        if path and os.path.exists(path):
            z = np.load(path, allow_pickle=False)
            self.items = [z[k] for k in sorted(z.files) if k.startswith("tpl_")]
            for k in ("threshold", "loose", "assist"):
                if k in z.files:
                    setattr(self, k, float(z[k]))

    @classmethod
    def from_clip(cls, features, audio, length_s=2.0):
        """the embeddings of one recording, ending ~0.2 s after the speech ends"""
        a = np.asarray(audio, np.float32)
        loud = np.nonzero(np.abs(a) > 0.25 * np.abs(a).max())[0]
        end = min(len(a), (loud[-1] if len(loud) else len(a)) + int(0.2 * RATE))
        n = int(length_s * RATE)
        seg = a[max(0, end - n):end]
        seg = np.concatenate([np.zeros(n - len(seg), np.float32), seg])
        return features.clips(seg[None])[0][-cls.LENGTH:]

    def add(self, features, audio):
        self.items.append(self.from_clip(features, audio))

    def distance(self, recent):
        if not self.items:
            return np.inf
        return min(dtw(recent[-len(t):], t) for t in self.items)

    def save(self, path=TEMPLATE_FILE):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        np.savez(path, threshold=np.float32(self.threshold), loose=np.float32(self.loose),
                 assist=np.float32(self.assist), **{f"tpl_{i:02d}": t for i, t in enumerate(self.items)})


# ------------------------------------------------------------------ model C: fallback CNN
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
    WINDOW_S = 1.0

    def __init__(self, path=CNN_FILE):
        z = np.load(path)
        self.p = {k: z[k] for k in z.files}
        self.threshold = float(self.p["threshold"]) if "threshold" in self.p else 0.5

    def prob(self, feat):
        """feat: (frames, 40) normalised log-mel of one 1 s window -> P(wake word)"""
        p = self.p
        x = feat[None, :, :].astype(np.float32)
        x = maxpool2(np.maximum(conv3x3(x, p["c1w"], p["c1b"]), 0))
        x = maxpool2(np.maximum(conv3x3(x, p["c2w"], p["c2b"]), 0))
        x = np.maximum(conv3x3(x, p["c3w"], p["c3b"]), 0).mean(axis=(1, 2))
        z = float(x @ p["fw"] + p["fb"])
        return 1.0 / (1.0 + np.exp(-z))


# ------------------------------------------------------------------ model D: PocketSphinx second opinion
class Keyword:
    """PocketSphinx keyword spotting for "hey pip"; feed() returns True when it heard the phrase"""

    def __init__(self, threshold=1e-20, phrase="hey pip"):
        from pocketsphinx import Decoder
        self.dec = Decoder(keyphrase=phrase, kws_threshold=float(threshold), loglevel="FATAL")
        self.dec.start_utt()
        self.utt_s, self.quiet_s = 0.0, 0.0

    @staticmethod
    def available():
        try:
            import pocketsphinx  # noqa: F401
            return True
        except ImportError:
            return False

    def feed(self, block):
        block = np.asarray(block, np.float32)
        pcm = (np.clip(block, -1, 1) * 32767).astype(np.int16)
        self.dec.process_raw(pcm.tobytes(), False, False)
        secs = len(block) / RATE
        self.utt_s += secs
        self.quiet_s = self.quiet_s + secs if np.abs(block).max() < 0.02 else 0.0
        if self.dec.hyp() is not None:
            self._restart()
            return True
        if self.utt_s > 30.0 and self.quiet_s > 1.0:       # start afresh in a pause now and then
            self._restart()
        return False

    def _restart(self):
        self.dec.end_utt()
        self.dec.start_utt()
        self.utt_s = 0.0


# ------------------------------------------------------------------ streaming detector
class WakeWord:
    """feed() microphone blocks; it returns True when "hey PIP" was just heard"""

    def __init__(self, use=("head", "templates", "kws"), head_path=HEAD_FILE, template_path=TEMPLATE_FILE,
                 cnn_path=CNN_FILE, features=None):
        if features is None and ("head" in use or "templates" in use) and SpeechFeatures.available():
            features = SpeechFeatures()
        self.features = features
        self.head = None              # model A; also lends its opinion to the templates
        if features is not None and head_path and os.path.exists(head_path):
            self.head = Head(head_path)
        self.use_head = "head" in use and self.head is not None
        self.tpl = Templates(template_path) if ("templates" in use and features is not None) else None
        if self.tpl is not None and not self.tpl.items:
            self.tpl = None
        self.cnn = None
        wants_cnn = "cnn" in use or (not self.use_head and self.tpl is None)      # the last resort
        if wants_cnn and cnn_path and os.path.exists(cnn_path):
            self.cnn = CNN(cnn_path)
        self.kws = None               # model D: only as a second opinion for the head
        rule = self.head.rule if self.head is not None else {}
        self.kws_lo = float(rule.get("kws_head_lo", 0.5))
        self.kws_win = float(rule.get("kws_window_s", 0.4))
        if "kws" in use and self.use_head and Keyword.available():
            try:
                self.kws = Keyword(rule.get("kws_threshold", 1e-20))
            except Exception:         # no English model in this pocketsphinx install
                self.kws = None
        self.samples = 0              # stream clock
        self.kws_hits = collections.deque(maxlen=8)
        self.recent = collections.deque(maxlen=16)        # (time, head probability)
        self.embs = np.zeros((CONTEXT, 96), np.float32)
        self.n_embs = 0
        self.streak = 0
        self.cooldown = 0.0
        self.last_prob, self.last_dist = 0.0, np.inf
        self.buf = np.zeros(int(CNN.WINDOW_S * RATE), np.float32)
        self.since = 0

    def available(self):
        return self.use_head or self.tpl is not None or self.cnn is not None

    def which(self):
        return [n for n, on in (("head", self.use_head), ("templates", self.tpl is not None),
                                ("kws", self.kws is not None), ("cnn", self.cnn is not None)) if on]

    def feed(self, block):
        block = np.asarray(block, np.float32)
        self.cooldown = max(0.0, self.cooldown - len(block) / RATE)
        self.samples += len(block)
        fired = False
        kws_now = self.kws is not None and self.kws.feed(block)
        if kws_now:
            self.kws_hits.append(self.samples)
        if self.features is not None and (self.use_head or self.tpl is not None):
            for e in self.features.feed(block):
                self.embs = np.concatenate([self.embs[1:], e[None]])
                self.n_embs += 1
                fired = self._check_embedding() or fired
        if kws_now and not fired and self.cooldown <= 0:
            # PocketSphinx finished the phrase a little after the head's peak: look back
            win = self.kws_win * RATE
            if any(p >= self.kws_lo and self.samples - t <= win for t, p in self.recent):
                fired = self._fire()
        if self.cnn is not None:
            n = len(block)
            self.buf = np.concatenate([self.buf[n:], block]) if n < len(self.buf) else block[-len(self.buf):]
            self.since += n
            while self.since >= int(0.1 * RATE):
                self.since -= int(0.1 * RATE)
                fired = self._check_cnn() or fired
        return fired

    def _fire(self):
        self.streak, self.cooldown = 0, COOLDOWN_S
        self.recent.clear()
        self.kws_hits.clear()
        return True

    def _check_embedding(self):
        if self.cooldown > 0 or self.n_embs < CONTEXT:
            self.streak = 0
            return False
        if self.head is not None:
            self.last_prob = self.head.prob(self.embs)
            self.recent.append((self.samples, self.last_prob))
        if self.use_head:
            if self.last_prob >= self.head.threshold:
                self.streak += 1
                if self.streak >= self.head.need:
                    return self._fire()
            else:
                self.streak = 0
            if self.kws is not None and self.last_prob >= self.kws_lo and \
                    any(abs(self.samples - t) <= self.kws_win * RATE for t in self.kws_hits):
                return self._fire()
        if self.tpl is not None:
            self.last_dist = self.tpl.distance(self.embs)
            if self.last_dist < self.tpl.threshold:
                return self._fire()
            if self.last_dist < self.tpl.loose and self.head is not None and self.last_prob >= self.tpl.assist:
                return self._fire()
        return False

    def _check_cnn(self):
        if self.cooldown > 0 or np.abs(self.buf).max() < 0.01:
            return False
        p = self.cnn.prob(normalise(logmel(self.buf)))
        if p > self.cnn.threshold:
            self.streak += 1
            if self.streak >= 2:
                return self._fire()
        else:
            self.streak = 0
        return False
