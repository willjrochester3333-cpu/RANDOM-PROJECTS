"""the whole brain on mock parts (no camera or microphone): commands go through to the body"""
from pipmini.behaviour.world import Heard
from pipmini.brain import Brain
from pipmini.hw.mock import MockRobot


class Clock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t


def make():
    clock = Clock()
    b = Brain(MockRobot(), clock=clock, use_vision=False, use_ears=False, voice_engine="chirps", motion_model="A")
    return b, clock


def run(b, clock, secs):
    for _ in range(int(secs / 0.1)):
        for _ in range(5):
            b.motion.tick(0.02)
        clock.t += 0.1
        b.tick(0.1)


def hear(b, text, intent, slots=None):
    b.heard_q.append(Heard(text=text, intent=intent, slots=slots or {}, confidence=1.0, t=b.t))


def test_walk_command_walks_and_answers():
    b, clock = make()
    run(b, clock, 1.0)
    hear(b, "walk forward", "walk_forward")
    run(b, clock, 1.0)
    assert b.motion.mode == "walk"
    assert any(kind == "say" for _, kind, _ in b.trace)
    assert b.robot.speaker.played


def test_stop_command_stops():
    b, clock = make()
    hear(b, "walk forward", "walk_forward")
    run(b, clock, 1.0)
    hear(b, "stop", "stop")
    run(b, clock, 0.5)
    assert b.motion.mode == "stand"


def test_sleep_then_wake():
    b, clock = make()
    hear(b, "go to sleep", "go_to_sleep")
    run(b, clock, 4.0)
    assert b.engine.current is not None and b.engine.current.name == "sleep"
    assert b.motion.mode == "sit"
    hear(b, "wake up", "wake_up")
    run(b, clock, 5.0)
    assert b.motion.mode in ("rise", "stand", "walk")


def test_leds_always_show_something():
    b, clock = make()
    run(b, clock, 2.0)
    cols = b.robot.leds.colours
    assert cols and any(sum(c) > 0 for c in cols)


def test_stays_cheerful_while_scolded():
    b, clock = make()
    for _ in range(10):
        hear(b, "bad robot", "scold")
        run(b, clock, 1.0)
    assert b.emotions.pad()[0] >= 0.25
