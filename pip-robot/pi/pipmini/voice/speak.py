"""
speak.py - PIP's voice

  A  espeak-ng  on every Raspberry Pi OS (apt install espeak-ng).  Robotic but clear, starts in
                about 0.1 s; pitch and speed follow the feeling.
  B  Piper      a natural neural voice (pip install piper-tts, plus one voice file in
                models/piper/, fetched by pi/install.sh).  Pitched up a little so PIP sounds
                young.  It could not be downloaded where this was written, so it is untested
                there: try it with  python3 -m pipmini.tools.say "Hello!" --engine piper
  C  chirps     no words: little duck-like chirps that follow the rhythm and tune of the
                sentence (questions rise, excitement bounces).  NumPy only, so PIP always has
                a voice, even with no speech engine at all.

Voice.say() never blocks: sentences queue up and a thread speaks them one after another,
moving the jaw with the loudness of the sound.
"""
import glob
import io
import math
import os
import queue
import re
import shutil
import subprocess
import threading
import time
import wave

import numpy as np

from .. import config as C

PIPER_DIR = os.path.join(C.MODELS, "piper")
RATE_OUT = 22050


def wav_to_float(data):
    """WAV bytes -> (float32 mono audio, rate).  espeak-ng's --stdout header may give a bogus size."""
    with wave.open(io.BytesIO(data)) as w:
        rate, ch, width = w.getframerate(), w.getnchannels(), w.getsampwidth()
        raw = w.readframes(w.getnframes())
    if not raw:                                   # header claimed nothing: take the rest of the file
        raw = data[44:]
    a = np.frombuffer(raw[:len(raw) // (2 * ch) * 2 * ch], np.int16).astype(np.float32) / 32768.0
    if ch > 1:
        a = a.reshape(-1, ch).mean(1)
    return a, rate


def resample(a, factor):
    """speed and pitch up by `factor` (simple linear interpolation)"""
    if abs(factor - 1.0) < 1e-3 or len(a) < 2:
        return a
    n = int(len(a) / factor)
    return np.interp(np.arange(n) * factor, np.arange(len(a)), a).astype(np.float32)


def tidy(audio, rate, volume=0.8):
    """trim silence, fade the ends, set the level"""
    a = np.asarray(audio, np.float32)
    if not len(a):
        return a
    loud = np.flatnonzero(np.abs(a) > 0.01)
    if len(loud):
        a = a[max(0, loud[0] - int(0.01 * rate)):loud[-1] + int(0.05 * rate)]
    f = min(len(a) // 2, int(0.005 * rate))
    if f > 0:
        ramp = np.linspace(0, 1, f, dtype=np.float32)
        a[:f] *= ramp
        a[-f:] *= ramp[::-1]
    peak = float(np.abs(a).max()) or 1.0
    return (a / peak * 0.9 * volume).astype(np.float32)


# ---------------------------------------------------------------------- A: espeak-ng
class Espeak:
    name = "espeak"

    def __init__(self, voice="en-gb+f4", pitch=72, speed=165):
        self.exe = shutil.which("espeak-ng") or shutil.which("espeak")
        self.voice, self.pitch, self.speed = voice, pitch, speed

    def available(self):
        return self.exe is not None

    def render(self, text, semitones=0.0, speed=1.0):
        p = int(np.clip(self.pitch + 3.5 * semitones, 0, 99))
        s = int(np.clip(self.speed * speed, 80, 300))
        out = subprocess.run([self.exe, "--stdout", "-v", self.voice, "-p", str(p), "-s", str(s), text],
                             capture_output=True, timeout=10).stdout
        return wav_to_float(out)


# ---------------------------------------------------------------------- B: Piper
class Piper:
    name = "piper"

    def __init__(self, model=None, lift=1.12):
        self.voice = None
        self.lift = lift                       # play 12 % fast: a younger voice
        paths = [model] if model else sorted(glob.glob(os.path.join(PIPER_DIR, "*.onnx")))
        if not paths or not os.path.exists(paths[0]):
            return
        try:
            from piper import PiperVoice
            self.voice = PiperVoice.load(paths[0])
            self.rate = int(self.voice.config.sample_rate)
        except Exception:
            self.voice = None

    def available(self):
        return self.voice is not None

    def _synth(self, text, length_scale):
        v = self.voice
        try:                                     # piper-tts 1.3+
            from piper import SynthesisConfig
            chunks = v.synthesize(text, syn_config=SynthesisConfig(length_scale=length_scale))
            return np.concatenate([c.audio_float_array for c in chunks])
        except ImportError:                      # piper-tts 1.2
            raw = b"".join(v.synthesize_stream_raw(text, length_scale=length_scale))
            return np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0

    def render(self, text, semitones=0.0, speed=1.0):
        k = self.lift * 2 ** (semitones / 12.0)                 # pitch factor
        a = self._synth(text, length_scale=k / speed)           # slower first, so speed-up keeps the pace
        return resample(a, k), self.rate


# ---------------------------------------------------------------------- C: chirps
def syllables(word):
    return max(1, len(re.findall(r"[aeiouy]+", word.lower())) - (1 if word.lower().endswith("e") and len(word) > 3 else 0))


class Chirps:
    name = "chirps"

    def __init__(self, base_hz=950.0, rate=RATE_OUT, seed=None):
        self.base, self.rate = base_hz, rate
        self.rng = np.random.default_rng(seed)

    def available(self):
        return True

    def _note(self, f0, f1, dur, bright=0.5, quack=False):
        sr = self.rate
        n = int(dur * sr)
        t = np.arange(n) / sr
        f = f0 * (f1 / f0) ** (t / max(dur, 1e-3))             # glide from f0 to f1
        ph = 2 * np.pi * np.cumsum(f) / sr
        wob = 1 + 0.03 * np.sin(2 * np.pi * 28 * t)            # a little flutter
        if quack:                                               # nasal buzz: many harmonics
            s = sum((0.8 ** k) * np.sin(k * ph * wob) for k in range(1, 9))
        else:
            s = np.sin(ph * wob) + bright * 0.35 * np.sin(2 * ph * wob) + bright * 0.12 * np.sin(3 * ph * wob)
        a = np.minimum(1, t / 0.012) * np.exp(-3.0 * t / max(dur, 1e-3))
        return (s * a).astype(np.float32)

    def render(self, text, semitones=0.0, speed=1.0):
        sr = self.rate
        words = re.findall(r"[A-Za-z']+|[!?.,]", text)
        out = [np.zeros(int(0.02 * sr), np.float32)]
        excited = "!" in text
        question = text.strip().endswith("?")
        base = self.base * 2 ** (semitones / 12.0)
        sylls = [w for w in words if w not in "!?.,"]
        total = sum(syllables(w) for w in sylls) or 1
        i = 0
        for w in words:
            if w in "!?.,":
                out.append(np.zeros(int((0.16 if w in ".!?" else 0.08) / speed * sr), np.float32))
                continue
            quack = w.lower().startswith("quack")
            for _ in range(syllables(w)):
                pos = i / total
                i += 1
                f = base * (1 + 0.25 * math.sin(3.0 * pos + len(w)) + 0.12 * self.rng.standard_normal())
                if question and pos > 0.7:
                    f1 = f * 1.5
                elif excited:
                    f1 = f * (1.3 if i % 2 else 0.85)
                else:
                    f1 = f * (0.85 if pos > 0.8 else 1.05)
                dur = (0.09 + 0.05 * self.rng.random()) / speed
                out.append(self._note(f, f1, dur, quack=quack))
                out.append(np.zeros(int(0.025 / speed * sr), np.float32))
            out.append(np.zeros(int(0.04 / speed * sr), np.float32))
        return np.concatenate(out), sr


ENGINES = {"espeak": Espeak, "piper": Piper, "chirps": Chirps}


def make_engine(kind="auto"):
    order = {"auto": ("piper", "espeak", "chirps")}.get(kind, (kind, "espeak", "chirps"))
    for k in order:
        e = ENGINES[k]()
        if e.available():
            return e
    return Chirps()


class Voice:
    """say(text, style) queues a sentence; a thread speaks it and moves the jaw"""

    def __init__(self, speaker, on_jaw=None, engine="auto", chirp_interjections=True, clock=time.monotonic):
        self.speaker, self.on_jaw = speaker, on_jaw
        self.clock = clock
        self.engine = make_engine(engine)
        self.chirps = Chirps()
        self.chirp_interjections = chirp_interjections
        self.q = queue.Queue(maxsize=4)
        self.speaking = False
        self.last_end = 0.0
        self.said = []                       # (time, engine, text): for tests and the log
        self.thread = None

    def start(self):
        if self.thread is None:
            self.thread = threading.Thread(target=self._run, daemon=True, name="voice")
            self.thread.start()
        return self

    def say(self, text, style=None):
        if not text:
            return
        try:
            self.q.put_nowait((text, style or {}))
        except queue.Full:                   # too much to say: drop the oldest
            try:
                self.q.get_nowait()
            except queue.Empty:
                pass
            self.q.put_nowait((text, style or {}))
        if self.thread is None:              # no thread (tests): speak now
            self._speak_one(*self.q.get_nowait())

    def busy(self, tail=0.3):
        """speaking, about to, or just finished (the microphone should not trust what it hears)"""
        return (self.speaking or not self.q.empty() or getattr(self.speaker, "busy", False)
                or self.clock() - self.last_end < tail)

    def render(self, text, style):
        semis, speed, vol = style.get("pitch", 0.0), style.get("speed", 1.0), style.get("volume", 0.8)
        eng = self.engine
        # a lone interjection ("Wheee!", "Hmm?") sounds cuter as chirps when the voice is robotic
        if self.chirp_interjections and eng.name == "espeak" and re.fullmatch(r"\s*(w+h+e+|o+h+|h+m+|e+p+)[!?.]*\s*", text.lower()):
            eng = self.chirps
        try:
            audio, rate = eng.render(text, semis, speed)
        except Exception:
            eng = self.chirps
            audio, rate = eng.render(text, semis, speed)
        return tidy(audio, rate, vol), rate, eng.name

    def _speak_one(self, text, style):
        self.speaking = True
        try:
            audio, rate, name = self.render(text, style)
            self.said.append((round(self.clock(), 2), name, text))
            jaw = self.on_jaw or (lambda level: None)
            self.speaker.play(audio, rate, on_level=lambda lv: jaw(min(1.0, lv / 0.15)))
        finally:
            if self.on_jaw:
                self.on_jaw(0.0)
            self.speaking = False
            self.last_end = self.clock()

    def stop(self, timeout=3.0):
        """finish the sentence being said, drop the rest and end the thread"""
        th = self.thread
        if th is None or not th.is_alive():
            return
        while True:
            try:
                self.q.get_nowait()
            except queue.Empty:
                break
        self.q.put(None)
        th.join(timeout)

    def _run(self):
        while True:
            job = self.q.get()
            if job is None:                  # stop()
                return
            text, style = job
            try:
                self._speak_one(text, style)
            except Exception:
                self.speaking = False
