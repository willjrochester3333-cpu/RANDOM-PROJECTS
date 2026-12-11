"""PIP's voice (chirps engine: needs nothing installed) and the wake-word detector"""
import numpy as np
import pytest

from pipmini.hw.mock import MockSpeaker
from pipmini.voice.speak import Chirps, Voice
from pipmini.voice import wakeword as WW


def test_chirps_render_audio():
    audio, rate = Chirps(seed=1).render("Hello friend!")
    assert rate > 8000 and len(audio) > rate * 0.2 and np.isfinite(audio).all()


def test_voice_plays_and_moves_the_jaw():
    jaw = []
    sp = MockSpeaker()
    v = Voice(sp, on_jaw=jaw.append, engine="chirps", clock=lambda: 0.0)
    v.say("Hi there!", {"pitch": 2.0})
    assert sp.played and v.said[-1][2] == "Hi there!"
    assert jaw and jaw[-1] == 0.0


def test_wake_word_stays_quiet_on_silence_and_noise():
    w = WW.WakeWord()
    if not w.available():
        pytest.skip("no wake-word model files (run install.sh)")
    rng = np.random.default_rng(0)
    fired = 0
    for i in range(200):                  # 16 s
        block = rng.normal(0, 0.003 if i < 100 else 0.03, WW.CHUNK).astype(np.float32)
        fired += bool(w.feed(block))
    assert fired == 0


def test_pocketsphinx_second_opinion_is_quiet_on_silence():
    if not WW.Keyword.available():
        pytest.skip("pocketsphinx not installed")
    k = WW.Keyword()
    assert not any(k.feed(np.zeros(WW.CHUNK, np.float32)) for _ in range(100))
