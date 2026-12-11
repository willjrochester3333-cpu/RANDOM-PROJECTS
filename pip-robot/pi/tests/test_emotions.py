"""PIP's feelings: a complex mix, but always happy and cheery underneath"""
import random

from pipmini.emotion.core import CHEER_FLOOR, EMOTIONS, EVENTS, PAD, Emotions
from pipmini.emotion.expression import Expression

GLOOMY = ["scold", "fell", "stuck", "bumped", "loud_noise", "task_failed", "user_sad", "dark",
          "battery_low", "goodbye", "face_lost"]


def test_every_feeling_is_a_pleasant_one():
    assert all(PAD[e][0] > 0 for e in EMOTIONS)


def test_never_below_the_cheer_floor_whatever_happens():
    rng = random.Random(1)
    em = Emotions(clock=lambda: 0.0)
    lowest = 1.0
    for step in range(18000):                       # 30 minutes at 10 Hz
        if rng.random() < 0.05:                      # something happens every 2 s or so
            name = rng.choice(GLOOMY) if rng.random() < 0.7 else rng.choice(list(EVENTS))
            em.event(name, strength=rng.uniform(0.5, 2.0))
        em.update(0.1)
        p = em.pad()[0]
        lowest = min(lowest, p)
        assert em.dominant()[0] in EMOTIONS
    assert lowest >= CHEER_FLOOR - 1e-9


def test_bounces_back_after_a_bad_patch():
    em = Emotions(clock=lambda: 0.0)
    for _ in range(5):
        em.event("scold")
        em.event("fell")
        em.update(0.5)
    for _ in range(600):                            # a quiet minute
        em.update(0.1)
    assert em.pad()[0] > 0.45


def test_good_things_lift_it():
    em = Emotions(clock=lambda: 0.0)
    for _ in range(50):
        em.update(0.1)
    before = em.pad()[0]
    em.event("praise")
    em.event("petted")
    em.update(0.1)
    assert em.pad()[0] > before
    assert em.dominant()[0] in ("joy", "love", "proud", "excited", "playful")


def test_expression_gives_leds_and_voice():
    ex = Expression("joy", 0.7, (0.7, 0.4, 0.3))
    cols = ex.leds(0.0, 12)
    assert len(cols) == 12 and all(len(c) == 3 for c in cols)
    assert all(0 <= v <= 255 for c in cols for v in c)
    assert "pitch" in ex.voice
