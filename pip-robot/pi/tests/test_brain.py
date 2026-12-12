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


def test_a_probable_mishearing_is_asked_again_not_acted_on():
    b, clock = make()
    run(b, clock, 0.5)
    b.heard_q.append(Heard(text="walk forward", intent="walk_forward", slots={}, confidence=1.0, t=b.t,
                           fit=-0.5, sure=False))
    run(b, clock, 1.0)
    said = [x[2] for x in b.trace if x[1] == "say"]
    assert b.motion.mode != "walk" and b.motion.vx == 0.0
    assert any("again" in s.lower() or "catch" in s.lower() for s in said)
    for _ in range(2):                  # more mishearings soon after: a head tilt, no more words
        b.heard_q.append(Heard(text="turn left", intent="turn_left", slots={}, confidence=1.0, t=b.t,
                               fit=-0.5, sure=False))
        run(b, clock, 3.0)
    said = [x[2] for x in b.trace if x[1] == "say"]
    assert sum("again" in s.lower() or "catch" in s.lower() or "hmm" in s.lower() for s in said) == 1
    assert b.motion.wz == 0.0


def test_play_turns_to_a_toy_then_walks_up_to_it():
    from pipmini.behaviour.world import Thing
    b, clock = make()
    run(b, clock, 0.5)
    toy = Thing(label="ball", yaw=0.0, pitch=-10.0, score=0.8, distance=0.5, body_yaw=40.0, body_pitch=-30.0)
    b.world.things = [toy]
    run(b, clock, 0.5)
    assert b.engine.current.name == "play" and b.motion.wz < 0          # turns right, towards it
    toy.body_yaw = 3.0
    run(b, clock, 0.5)
    assert b.motion.vx > 0                                                # then walks to it
    toy.distance = 0.1
    run(b, clock, 0.5)
    assert b.motion.vx == 0                                               # and stops beside it


def test_sit_down_means_stay_sitting_even_when_a_toy_turns_up():
    from pipmini.behaviour.world import Thing
    b, clock = make()
    run(b, clock, 0.5)
    hear(b, "sit down", "sit_down")
    run(b, clock, 2.0)
    assert b.motion.mode == "sit"
    b.world.things = [Thing(label="ball", yaw=0.0, pitch=-10.0, score=0.8, distance=0.5, body_yaw=0.0,
                            body_pitch=-30.0)]
    for _ in range(20):
        run(b, clock, 0.5)
        assert b.motion.mode == "sit" and b.motion.vx == 0.0  # still sitting: you asked it to,
        cur = b.engine.current                                 # and no game or wander starts
        assert cur is None or cur.name not in ("play", "explore", "seek")
    hear(b, "stand up", "stand_up")
    run(b, clock, 3.0)
    assert b.motion.mode != "sit"


def test_a_toy_that_is_never_seen_again_is_given_up_and_ignored():
    from pipmini.behaviour.world import Thing
    b, clock = make()
    run(b, clock, 0.5)
    ghost = Thing(label="block", yaw=0.0, pitch=-10.0, score=0.6, distance=0.6, body_yaw=0.0, body_pitch=-25.0)
    ghost.age = 0.8                                                       # only glimpsed, not seen again
    b.world.things = [ghost]
    run(b, clock, 6.0)
    assert b.engine.current is None or b.engine.current.name != "play"
    assert b.engine.toy() is None                                         # that spot is ignored for a while


def test_what_can_you_see_uses_taught_names_once():
    from pipmini.behaviour.talk import describe_seen
    from pipmini.behaviour.world import Thing
    ball = Thing(label="ball", yaw=1, pitch=-20, score=0.7, body_yaw=10, body_pitch=-30)
    rex = Thing(label="Rex", yaw=1, pitch=-20, score=0.9, body_yaw=11, body_pitch=-30)   # the same ball, taught
    blob = Thing(label="orange thing", yaw=1, pitch=-20, score=0.5, body_yaw=-30, body_pitch=-30)
    assert describe_seen([ball, rex, blob], [object()]) == "you, Rex and an orange thing"
    assert describe_seen([ball], []) == "a ball"
    assert describe_seen([], []) == "nothing much, just the room"


def test_turn_command_turns_until_the_gyro_says_far_enough():
    b, clock = make()
    run(b, clock, 0.5)
    hear(b, "turn left", "turn_left")
    run(b, clock, 2.0)
    assert b.motion.mode == "walk" and b.motion.wz > 0          # the mock's gyro says it hasn't turned yet
    b.motion.heading += 58.0                                     # now it has turned about 60 degrees
    run(b, clock, 0.5)
    assert b.motion.wz == 0.0 and b.motion.mode == "stand"
    hear(b, "turn right ninety degrees", "turn_right", {"number": 90})
    run(b, clock, 17.0)                                          # never turns: it gives up in the end
    assert b.motion.wz == 0.0 and b.motion.mode == "stand"


def test_something_close_ahead_stops_even_a_walk_command():
    b, clock = make()
    run(b, clock, 0.5)
    hear(b, "walk forward ten steps", "walk_forward", {"number": 10})
    run(b, clock, 1.0)
    assert b.motion.mode == "walk" and b.motion.vx > 0
    b.world.sonar = b.world.sonar_steady = 0.15                  # a wall, 15 cm from the chest
    run(b, clock, 0.3)
    assert b.engine.current.name == "obstacle" and b.motion.vx <= 0
    said = [x[2] for x in b.trace if x[1] == "say"]
    assert any("way" in s.lower() or "wall" in s.lower() for s in said)
    run(b, clock, 1.5)                                           # backs off a little, then turns
    assert b.engine.current.name == "obstacle" and b.motion.wz != 0.0
    b.world.sonar = b.world.sonar_steady = 1.0                   # turned away: the way is clear
    b.motion.heading += 45.0
    run(b, clock, 1.0)
    assert b.engine.command.move is None                         # the walk doesn't carry on into the wall
    assert b.engine.current is None or b.engine.current.name != "obstacle"


def test_come_here_stops_at_the_person_without_backing_away():
    b, clock = make()
    run(b, clock, 0.5)
    hear(b, "come here", "come_here")
    run(b, clock, 1.0)
    assert b.motion.mode == "walk" and b.motion.vx > 0
    b.world.sonar = b.world.sonar_steady = 0.15                  # someone's legs, 15 cm away
    run(b, clock, 0.3)
    assert b.motion.vx == 0.0 and b.engine.command.move is None
    said = [x[2] for x in b.trace if x[1] == "say"]
    assert any("here i am" in s.lower() or "made it" in s.lower() for s in said)
    for _ in range(10):                                          # no backing off, no turning away
        run(b, clock, 0.1)
        assert b.motion.vx >= 0.0 and b.motion.wz == 0.0


def test_one_stray_echo_does_not_stop_a_walk():
    b, clock = make()
    run(b, clock, 0.5)
    hear(b, "walk forward", "walk_forward")
    run(b, clock, 1.0)
    b.world.sonar, b.world.sonar_steady = 0.1, 1.2               # one short reading after a long one
    run(b, clock, 0.3)
    assert b.engine.current.name == "command" and b.motion.vx > 0


def test_run_stops_its_threads_then_relaxes_the_servos():
    # a thread still inside a model when Python exits can abort it (seen on Python 3.11), and
    # the motion thread must not move the servos again once they are relaxed
    import threading
    import time
    r = MockRobot()
    b = Brain(r, use_vision=False, use_ears=False, voice_engine="chirps", motion_model="A")
    b.run(0.6)
    assert r.servos.relaxed
    alive = [t.name for t in threading.enumerate() if t.name in ("motion", "vision", "ears", "asr", "voice")]
    assert alive == []
    n = len(r.servos.history)
    time.sleep(0.1)
    assert len(r.servos.history) == n
