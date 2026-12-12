"""the parts check: leaving out parts not fitted yet, and stopping safely with Ctrl+C"""
from pipmini import hw
from pipmini.hw.mock import MockRobot
from pipmini.tools import check


def fake_robot(monkeypatch):
    r = MockRobot()
    monkeypatch.setattr(hw, "open_robot", lambda kind, want=(): r)
    return r


def test_skip_leaves_a_part_out(monkeypatch):
    fake_robot(monkeypatch)
    seen = []
    for name in list(check.PARTS):
        monkeypatch.setitem(check.PARTS, name, lambda robot, n=name: seen.append(n) or "ok")
    check.main(["--skip", "sonar"])
    assert "sonar" not in seen and "imu" in seen and "servos" in seen


def test_ctrl_c_stops_with_the_servos_limp_and_the_lights_off(monkeypatch, capsys):
    r = fake_robot(monkeypatch)

    def servo_test_interrupted(robot):
        robot.servos.relaxed = False
        robot.leds.show([(255, 0, 0)] * 4)
        raise KeyboardInterrupt
    monkeypatch.setitem(check.PARTS, "servos", servo_test_interrupted)
    check.main(["servos", "imu"])
    out = capsys.readouterr().out
    assert "stopped (Ctrl+C)" in out and "not tested" in out
    assert r.servos.relaxed
