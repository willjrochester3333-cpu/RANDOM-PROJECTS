"""
hw - PIP's body.  open_robot() gives an object with the same parts whether they are real
(on the Pi), simulated (train/simrobot.py, MuJoCo) or stand-ins for tests (mock.py):

    robot.servos.move({joint: deg})     robot.servos.relax()
    robot.imu.update() -> (gravity in body axes, gyro rad/s)
    robot.sonar.read() -> metres or None
    robot.camera.frame() -> RGB array      robot.laser.pulse()
    robot.leds.show([(r, g, b), ...])      robot.screen.text(...)  (optional)
    robot.mic.read() -> float32 block      robot.speaker.play(audio, rate, on_level)

A part that is missing or fails to open is replaced by a stand-in and listed in robot.missing,
so PIP still runs with, say, no camera plugged in.
"""
from .mock import MockRobot


class RealRobot:
    def __init__(self, want=("servos", "imu", "sonar", "leds", "laser", "camera", "mic", "speaker", "screen")):
        from . import devices as D
        from .servos import Servos
        from .imu import Attitude
        mock = MockRobot()
        self.missing = {}
        makers = dict(servos=Servos, imu=Attitude, sonar=D.Sonar, leds=D.LedStrip, laser=D.Laser,
                      camera=D.Camera, mic=D.Microphone, speaker=D.Speaker, screen=D.Screen)
        for name, make in makers.items():
            part = None
            if name in want:
                try:
                    part = make()
                except Exception as e:           # noqa: BLE001 - report any failure and carry on
                    self.missing[name] = f"{type(e).__name__}: {e}"
            else:
                self.missing[name] = "not requested"
            setattr(self, name, part if part is not None else getattr(mock, name))
        self.kind = "real"

    def close(self):
        for name in ("servos", "leds", "laser", "camera", "mic", "sonar"):
            part = getattr(self, name, None)
            if part is not None and hasattr(part, "close"):
                try:
                    part.close()
                except Exception:
                    pass


def open_robot(kind="real", **kw):
    if kind == "real":
        return RealRobot(**kw)
    if kind == "mock":
        return MockRobot(**kw)
    if kind == "sim":
        import os
        import sys
        sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "..", "train"))
        from simrobot import SimRobot
        return SimRobot(**kw)
    raise ValueError(kind)
