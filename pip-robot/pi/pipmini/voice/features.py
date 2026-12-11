"""
features.py - log-mel spectrograms in plain NumPy (no librosa), the same on the Pi and in training.

16 kHz audio, 25 ms windows every 10 ms, 40 mel bands from 60 Hz to 7.6 kHz.
"""
import numpy as np

RATE = 16000
WIN, HOP, NFFT, NMELS = 400, 160, 512, 40


def _mel(f):
    return 2595.0 * np.log10(1.0 + f / 700.0)


def _hz(m):
    return 700.0 * (10 ** (m / 2595.0) - 1.0)


def mel_filters(n=NMELS, nfft=NFFT, rate=RATE, lo=60.0, hi=7600.0):
    pts = _hz(np.linspace(_mel(lo), _mel(hi), n + 2))
    bins = np.floor((nfft + 1) * pts / rate).astype(int)
    fb = np.zeros((n, nfft // 2 + 1), np.float32)
    for i in range(n):
        a, b, c = bins[i], bins[i + 1], bins[i + 2]
        for k in range(a, b):
            fb[i, k] = (k - a) / max(b - a, 1)
        for k in range(b, c):
            fb[i, k] = (c - k) / max(c - b, 1)
    return fb


FB = mel_filters()
WINDOW = np.hanning(WIN).astype(np.float32)


def logmel(audio):
    """audio: float32 (n,) at 16 kHz -> (frames, 40) log-mel"""
    audio = np.asarray(audio, np.float32)
    if len(audio) < WIN:
        audio = np.pad(audio, (0, WIN - len(audio)))
    n = 1 + (len(audio) - WIN) // HOP
    idx = np.arange(WIN)[None, :] + HOP * np.arange(n)[:, None]
    frames = audio[idx] * WINDOW
    spec = np.abs(np.fft.rfft(frames, NFFT)) ** 2
    return np.log(spec @ FB.T + 1e-6).astype(np.float32)


def normalise(feat):
    """per-band mean removal (cancels the microphone's colour) and a global scale"""
    f = feat - feat.mean(axis=0, keepdims=True)
    return (f / 4.0).astype(np.float32)


DCT = np.cos(np.pi / NMELS * (np.arange(NMELS)[None, :] + 0.5) * np.arange(13)[:, None]).astype(np.float32)


def mfcc(feat):
    """13 cepstral coefficients per frame from log-mel frames"""
    return feat @ DCT.T
