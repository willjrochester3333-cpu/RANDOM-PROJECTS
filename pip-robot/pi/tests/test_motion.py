"""the 50 Hz motion controller on mock parts: modes, safety and limits"""
import math

import numpy as np

from pipmini import config as C
from pipmini.hw.mock import MockRobot
from pipmini.motion.controller import Motion


def ticks(m, secs, dt=0.02):
    for _ in range(int(round(secs / dt))):
        m.tick(dt)


def tilt_imu(robot, fwd_deg, rate=0.0):
    a = math.radians(fwd_deg)
    robot.imu.g = np.array([0.0, -math.sin(a), -math.cos(a)])
    robot.imu.gyro = np.array([math.radians(rate), 0.0, 0.0])


def test_stands_quietly_within_joint_limits():
    r = MockRobot()
    m = Motion(r, model="A")
    ticks(m, 2.0)
    assert m.mode == "stand" and m.pop_events() == []
    for pose in r.servos.history:
        assert C.clamp_pose(pose) == pose


def test_walk_moves_the_legs_and_stop_stops():
    r = MockRobot()
    m = Motion(r, model="A")
    m.walk(0.04)
    ticks(m, 2.0)
    hips = [p["hip_pitch.L"] for p in r.servos.history[-50:]]
    assert m.mode == "walk" and max(hips) - min(hips) > 2.0
    m.stop()
    ticks(m, 0.1)
    assert m.mode == "stand"


def test_sit_bends_the_legs_and_stands_again():
    r = MockRobot()
    m = Motion(r, model="A")
    m.sit()
    ticks(m, m.sit_s + 0.5)
    assert m.mode == "sit" and r.servos.angles["knee.L"] < -30
    m.stand()
    ticks(m, m.sit_s + 0.5)
    assert m.mode == "stand" and abs(r.servos.angles["knee.L"]) < 5


def test_walk_while_sitting_gets_up_first():
    r = MockRobot()
    m = Motion(r, model="A")
    m.sit()
    ticks(m, m.sit_s + 0.5)
    m.walk(0.03)
    assert m.mode == "rise"
    ticks(m, m.sit_s + 0.5)
    assert m.mode == "walk"


def test_fall_detected_then_goes_limp_and_waits_to_be_stood_up():
    r = MockRobot()
    m = Motion(r, model="A")
    ticks(m, 0.5)
    for k in range(40):                     # tipping over forwards, faster and faster
        tilt_imu(r, 3.0 * k, rate=150.0)
        m.tick(0.02)
    assert "fell" in m.pop_events()
    ticks(m, 0.6)
    assert m.mode == "fallen" and r.servos.relaxed
    tilt_imu(r, 0.0)
    ticks(m, 1.5)
    assert m.mode == "stand" and "upright_again" in m.pop_events()


def test_upside_down_is_not_upright():
    r = MockRobot()
    m = Motion(r, model="A")
    m.mode = "fallen"
    r.imu.g = np.array([0.0, 0.0, 1.0])     # lying on its back, upside down
    ticks(m, 2.0)
    assert m.mode == "fallen"


def test_look_at_turns_the_head_the_right_way():
    r = MockRobot()
    m = Motion(r, model="A")
    m.look_at(30.0, 10.0)                   # 30 deg to PIP's right, 10 deg up
    ticks(m, 1.0)
    yaw, pitch = m.head_direction()
    assert abs(yaw - 30.0) < 1.0 and abs(pitch - 10.0) < 1.0
    assert r.servos.angles["head_yaw"] < 0  # the joint turns left for +, so right is -


def test_a_gesture_keeps_the_head_aimed_where_it_was():
    # a wave started while looking up at a face used to add the head aim twice (22 deg up became 44)
    r = MockRobot()
    m = Motion(r, model="A")
    m.look_at(-13.0, 22.0)
    m.set_jaw(0.8)
    ticks(m, 1.0)
    m.set_jaw(0.0)
    m.gesture("wave")
    for _ in range(40):
        m.tick(0.02)
        yaw, pitch = m.head_direction()
        assert abs(yaw + 13.0) < 1.0 and abs(pitch - 22.0) < 1.0
    assert m.upper.get("jaw", 0.0) < 1.0     # and the jaw doesn't stay open for the whole wave


def test_picked_up_then_put_down_even_with_servo_wobble():
    r = MockRobot()
    m = Motion(r, model="A")
    ticks(m, 1.0)
    rng = np.random.default_rng(0)
    for _ in range(15):                                   # lifted: big jolts
        r.imu.acc = np.array([0.0, 0.0, 1.0]) + rng.normal(0, 0.5, 3)
        r.imu.gyro = rng.normal(0, 1.0, 3)
        m.tick(0.02)
    assert m.mode == "held" and "picked_up" in m.pop_events()
    for _ in range(100):                                  # carried about for 2 s: stays held
        r.imu.acc = np.array([0.0, 0.0, 1.0]) + rng.normal(0, 0.3, 3)
        r.imu.gyro = np.array([0.0, 0.0, 1.2]) + rng.normal(0, 0.3, 3)
        m.tick(0.02)
    assert m.mode == "held"
    for _ in range(150):                                  # on the floor: still, but the servos wobble it
        r.imu.acc = np.array([0.0, 0.0, 1.0]) + rng.normal(0, 0.1, 3)
        r.imu.gyro = rng.normal(0, 0.05, 3)
        m.tick(0.02)
    assert m.mode == "stand" and "put_down" in m.pop_events()


def test_gestures_are_gentler_while_walking():
    def biggest_arm(walk):
        r = MockRobot()
        m = Motion(r, model="A")
        if walk:
            m.walk(0.03)
        ticks(m, 0.5)
        m.gesture("bounce")
        ticks(m, 0.3)
        return max(m.upper["arm.L"], m.upper["arm.R"])
    still, walking = biggest_arm(False), biggest_arm(True)
    assert still > 15.0 and abs(walking - 0.5 * still) < 1.0


def test_heading_follows_the_gyro():
    r = MockRobot()
    m = Motion(r, model="A")
    r.imu.gyro = np.array([0.0, 0.0, math.radians(30.0)])      # turning left at 30 deg/s
    ticks(m, 1.0)
    assert abs(m.heading - 30.0) < 1.5


def test_servos_wake_one_at_a_time_legs_first(monkeypatch):
    import pipmini.hw.servos as S
    from pipmini import config as C

    class Bus:
        def __init__(self):
            self.writes = []

        def write_byte_data(self, addr, reg, val):
            self.writes.append(("byte", reg, val))

        def write_i2c_block_data(self, addr, reg, data):
            self.writes.append(("block", reg, list(data)))

    bus = Bus()
    board = S.PCA9685(smbus=bus)
    assert ("byte", S.ALL_LED_OFF_H, 0x10) in bus.writes          # every channel starts limp
    clock = [100.0]
    monkeypatch.setattr(S.time, "monotonic", lambda: clock[0])
    servos = S.Servos(board=board, cal={})
    pose = {j: 0.0 for j in C.JOINTS}
    awake = []
    for tick in range(60):                                          # 1.2 s of 50 Hz ticks
        servos.move(pose)
        awake.append(len(servos.angles))
        clock[0] += 0.02
    assert awake[0] == 1 and awake[2] == 1 and awake[3] == 2       # one more every 60 ms
    assert max(b - a for a, b in zip(awake, awake[1:])) == 1
    assert awake[-1] == 16
    assert list(servos.angles)[:2] == ["knee.L", "knee.R"]
    servos.relax()
    servos.move(pose)
    assert len(servos.angles) == 1                                  # after going limp: again


def test_model_b_holds_its_heading_when_walking_straight():
    import pytest
    r = MockRobot()
    m = Motion(r, model="B")
    if m.model != "B":
        pytest.skip("no walking network file")
    seen = []
    real = m.walker.step

    def spy(dt, vx, wz, *rest):
        seen.append(wz)
        return real(dt, vx, wz, *rest)
    m.walker.step = spy
    ticks(m, 0.5)
    m.walk(0.04)
    r.imu.gyro = np.array([0.0, 0.0, 0.15])          # drifting left at 0.15 rad/s (9 deg/s)
    ticks(m, 2.0)
    assert seen[-1] < -0.1                           # so it steers right, back the way it was going
    m.walk(0.04, 0.3)                                # asked to turn: it turns as asked
    ticks(m, 0.2)
    assert seen[-1] == 0.3
    m.walk(0.04)                                     # straight again: holds the new heading,
    r.imu.gyro = np.zeros(3)                         # not the old one
    ticks(m, 0.2)
    assert seen[-1] == 0.0
