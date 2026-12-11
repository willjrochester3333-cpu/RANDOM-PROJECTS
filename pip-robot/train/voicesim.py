"""
voicesim.py - a voice simulator: many speakers, many rooms, many noises.

The "Isaac Sim" of PIP's ears.  Speech comes from the open-source synthesisers in Ubuntu
(espeak-ng with its accents and voice variants, MBROLA diphone voices, flite and festival),
at random pitches and speeds.  Then each clip is put in a simulated room:
- the room: a synthetic impulse response (direct sound, early reflections and a reverb tail
  with a random reverberation time of 0.1-0.8 s);
- distance and microphone: level, a random tone tilt, sometimes clipping;
- noise at 0-30 dB below the voice: white, pink or brown hiss, mains hum, PIP's own servo
  whine, music-like chords, or other people talking (babble).

    sudo apt install espeak-ng mbrola mbrola-us1 mbrola-us2 mbrola-us3 mbrola-en1 flite festival
"""
import os
import subprocess
import tempfile
import wave

import numpy as np

RATE = 16000

ESPEAK_ACCENTS = ["en", "en-us", "en-gb-scotland", "en-gb-x-gbclan", "en-gb-x-rp", "en-gb-x-gbcwmd", "en-029"]
ESPEAK_VARIANTS = ["", "m1", "m2", "m3", "m4", "m5", "m6", "m7", "f1", "f2", "f3", "f4", "f5", "klatt", "klatt2",
                   "klatt3", "croak", "Alicia", "Andrea", "Annie", "Denis", "Michael", "adam", "anika",
                   "aunty", "belinda", "benjamin", "caleb", "david", "edward", "grandma", "grandpa", "john",
                   "linda", "max", "norbert", "paul", "pedro", "quincy", "robert", "steph", "travis", "victor",
                   "zac", "Hugo", "Lee", "Mario", "Mike", "Tweaky", "Storm", "Gene", "Jacky", "Annie"]
MBROLA_TRAIN = ["mb-us2", "mb-us3"]
MBROLA_TEST = ["mb-us1", "mb-en1"]
FLITE_TRAIN = ["kal", "awb", "rms"]
FLITE_TEST = ["slt", "kal16"]
FESTIVAL_TEST = ["kal_diphone", "cmu_us_slt_arctic_hts"]


def _read_wav(path):
    with wave.open(path) as w:
        rate, n, ch, sw = w.getframerate(), w.getnframes(), w.getnchannels(), w.getsampwidth()
        raw = w.readframes(n)
    a = np.frombuffer(raw, dtype=np.int16 if sw == 2 else np.uint8).astype(np.float32)
    a = a / 32768.0 if sw == 2 else (a - 128) / 128.0
    if ch > 1:
        a = a.reshape(-1, ch).mean(1)
    if rate != RATE:
        t = np.arange(int(len(a) * RATE / rate)) * rate / RATE
        a = np.interp(t, np.arange(len(a)), a).astype(np.float32)
    return a


def synth(text, engine, voice, pitch=50, speed=160):
    """speak text with one synthesiser voice; returns float32 audio at 16 kHz (or None)"""
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        path = f.name
    try:
        if engine == "espeak":
            cmd = ["espeak-ng", "-v", voice, "-p", str(int(pitch)), "-s", str(int(speed)), "-w", path, text]
        elif engine == "flite":
            cmd = ["flite", "-voice", voice, "-t", text, "-o", path]
        elif engine == "festival":
            subprocess.run(["text2wave", "-eval", f"(voice_{voice})", "-o", path], input=text.encode(),
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30, check=True)
            cmd = None
        else:
            raise ValueError(engine)
        if cmd is not None:
            subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20, check=True)
        a = _read_wav(path)
        return a if len(a) > 800 and np.abs(a).max() > 1e-3 else None
    except (subprocess.SubprocessError, OSError, wave.Error, EOFError):
        return None
    finally:
        if os.path.exists(path):
            os.unlink(path)


def random_voice(rng, split="train"):
    """(engine, voice, pitch, speed): train and test use different voices"""
    if split == "train":
        r = rng.random()
        if r < 0.7:
            acc = rng.choice(ESPEAK_ACCENTS)
            var = rng.choice(ESPEAK_VARIANTS)
            return "espeak", acc + ("+" + var if var else ""), rng.uniform(15, 95), rng.uniform(110, 210)
        if r < 0.85:
            return "espeak", str(rng.choice(MBROLA_TRAIN)), rng.uniform(25, 75), rng.uniform(120, 190)
        return "flite", str(rng.choice(FLITE_TRAIN)), 50, 160
    r = rng.random()
    if r < 0.5:
        return "espeak", str(rng.choice(MBROLA_TEST)), rng.uniform(25, 75), rng.uniform(120, 190)
    if r < 0.75:
        return "flite", str(rng.choice(FLITE_TEST)), 50, 160
    return "festival", str(rng.choice(FESTIVAL_TEST)), 50, 160


def trim(a, thr=0.02):
    idx = np.where(np.abs(a) > thr * np.abs(a).max())[0]
    return a[idx[0]:idx[-1] + 1] if len(idx) else a


# ------------------------------------------------------------------ the room
def impulse_response(rng):
    rt60 = rng.uniform(0.1, 0.8)
    n = int(RATE * min(1.0, rt60 * 1.2))
    t = np.arange(n) / RATE
    tail = rng.normal(0, 1, n) * np.exp(-6.9 * t / rt60)
    tail[: int(0.003 * RATE)] = 0.0
    ir = tail * rng.uniform(0.05, 0.4) / np.sqrt(np.sum(tail ** 2) + 1e-9)
    ir[0] = 1.0
    for _ in range(rng.integers(2, 6)):                      # early reflections off walls, desk
        k = int(rng.uniform(0.002, 0.03) * RATE)
        if k < n:
            ir[k] += rng.uniform(0.1, 0.6) * rng.choice([-1, 1])
    return ir.astype(np.float32)


def convolve(a, ir):
    n = len(a) + len(ir) - 1
    nf = 1 << (n - 1).bit_length()
    return np.fft.irfft(np.fft.rfft(a, nf) * np.fft.rfft(ir, nf), nf)[:len(a)].astype(np.float32)


def coloured_noise(rng, n, kind):
    w = rng.normal(0, 1, n).astype(np.float32)
    if kind == "white":
        return w
    f = np.fft.rfft(w)
    k = np.arange(len(f)) + 1.0
    f /= np.sqrt(k) if kind == "pink" else k
    out = np.fft.irfft(f, n).astype(np.float32)
    return out / (out.std() + 1e-9)


def noise(rng, n, babble_pool=None):
    kind = rng.choice(["white", "pink", "brown", "hum", "servo", "music", "babble", "babble"])
    t = np.arange(n) / RATE
    if kind in ("white", "pink", "brown"):
        return coloured_noise(rng, n, kind)
    if kind == "hum":
        f0 = rng.choice([50.0, 60.0])
        return sum(np.sin(2 * np.pi * f0 * h * t + rng.uniform(0, 6)) / h for h in range(1, 6)).astype(np.float32)
    if kind == "servo":                                       # PIP's own motors whining
        f = rng.uniform(1500, 6000)
        am = 0.5 + 0.5 * np.sin(2 * np.pi * rng.uniform(1, 6) * t)
        return (np.sin(2 * np.pi * f * t) * am + 0.3 * coloured_noise(rng, n, "white")).astype(np.float32)
    if kind == "music":
        out = np.zeros(n, np.float32)
        seg = int(rng.uniform(0.2, 0.6) * RATE)
        for s in range(0, n, seg):
            for note in rng.choice(np.arange(48, 84), 3):
                f = 440.0 * 2 ** ((note - 69) / 12)
                e = min(seg, n - s)
                out[s:s + e] += np.sin(2 * np.pi * f * t[:e]) * np.exp(-3 * t[:e])
        return out
    if babble_pool:
        out = np.zeros(n, np.float32)
        for _ in range(rng.integers(1, 4)):
            b = babble_pool[rng.integers(len(babble_pool))]
            if len(b) < n:
                b = np.tile(b, n // len(b) + 1)
            s = rng.integers(0, len(b) - n + 1)
            out += b[s:s + n]
        return out
    return coloured_noise(rng, n, "pink")


def room(a, rng, babble_pool=None, snr=None):
    """a clip as PIP's microphone would hear it somewhere in a house"""
    a = trim(a)
    a = a / (np.abs(a).max() + 1e-9)
    if rng.random() < 0.85:
        a = convolve(a, impulse_response(rng))
    # tone tilt (mic and distance)
    if rng.random() < 0.7:
        f = np.fft.rfft(a)
        k = np.linspace(0, 1, len(f))
        f *= (1.0 + rng.uniform(-0.6, 0.4) * k)
        a = np.fft.irfft(f, len(a)).astype(np.float32)
    return a


def mix(speech, rng, length, offset=None, babble_pool=None, snr_db=None):
    """place speech in a window of `length` samples with noise; returns the window"""
    out = np.zeros(length, np.float32)
    if speech is not None and len(speech):
        s = speech[:length]
        if offset is None:
            offset = rng.integers(0, max(1, length - len(s) + 1))
        out[offset:offset + len(s)] += s[:length - offset]
    p_sig = np.mean(out ** 2) if speech is not None else 1e-4
    nz = noise(rng, length, babble_pool)
    snr = rng.uniform(0, 30) if snr_db is None else snr_db
    nz *= np.sqrt(max(p_sig, 1e-6) / (np.mean(nz ** 2) + 1e-12) / 10 ** (snr / 10))
    if speech is None:
        nz *= rng.uniform(0.05, 1.0)
    out = out + nz
    out *= rng.uniform(0.05, 0.9) / (np.abs(out).max() + 1e-9)
    if rng.random() < 0.05:
        out = np.clip(out * 3.0, -0.9, 0.9)
    return out.astype(np.float32)
