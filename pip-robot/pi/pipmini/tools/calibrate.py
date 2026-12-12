"""
calibrate.py - fit PIP's software to your build (each part once; run again any time)

    python3 -m pipmini.tools.calibrate servos   trim each servo so the joint is straight at 0
    python3 -m pipmini.tools.calibrate imu      stand PIP up, then lay it on its back
    python3 -m pipmini.tools.calibrate laser    PIP faces a wall at 4-6 distances you measure
    python3 -m pipmini.tools.calibrate light    lights on, then off: what "dark" is in your room

Saved in ~/.config/pipmini/calibration.json.
"""
import argparse
import time

import numpy as np

from .. import config as C
from ._io import ask, save_calibration, yes

ZERO_POSE = """
In the zero pose PIP stands straight: legs straight down, feet flat and pointing forward,
arms down by its sides, neck and head straight up, looking forward, beak closed."""


def servos():
    from ..hw.servos import Servos
    s = Servos()
    cal = C.load_calibration()
    trims = dict(cal["trim_us"])
    dirs = dict(cal["direction"])
    print(ZERO_POSE)
    print("For each joint: + / - nudge it (10 us steps, ++ / -- for 50), Enter when it's straight.")
    s.cal = dict(cal, trim_us=trims, direction=dirs)
    for _ in range(60):                  # the servos wake one at a time: give them all a second
        s.move({k: 0.0 for k in C.JOINTS})
        time.sleep(0.02)
    for j in C.JOINTS:
        s.move({k: 0.0 for k in C.JOINTS}, dt=1.0)
        while True:
            a = ask(f"  {j:12s} trim {trims[j]:+6.0f} us:")
            if a == "":
                break
            step = {"+": 10, "-": -10, "++": 50, "--": -50}.get(a)
            if step is None:
                continue
            trims[j] += step
            s.cal["trim_us"] = trims
            s.move({j: 0.0}, dt=1.0)
        # direction: a small positive move should go the way the model says
        s.move({j: 15.0}, dt=1.0)
        # from the joint axes in sim/pip3d.xml (x = PIP's left): + turns about the axis by the right-hand rule
        hint = {"hip_pitch": "the leg swings BACK", "knee": "the foot swings BACK", "ankle": "the toes point DOWN",
                "hip_roll": "the leg moves OUT to the side", "hip_yaw": "the toes turn IN",
                "arm": "the arm swings FORWARD and up", "neck_pitch": "the neck tips FORWARD",
                "head_pitch": "the head nods DOWN", "head_yaw": "the head turns to PIP's LEFT",
                "jaw": "the beak OPENS"}[j.split(".")[0]]
        if not yes(f"     at +15 degrees {hint}?"):
            dirs[j] = -dirs[j]
            s.cal["direction"] = dirs
            print("     direction flipped")
        s.move({j: 0.0}, dt=1.0)
    s.relax()
    save_calibration(dict(trim_us=trims, direction=dirs))


def imu():
    from ..hw.imu import MPU6050
    chip = MPU6050()

    def still(secs=3.0):
        acc, gyr = [], []
        t0 = time.time()
        while time.time() - t0 < secs:
            a, g = chip.read()
            acc.append(a)
            gyr.append(g)
            time.sleep(0.01)
        return np.mean(acc, 0), np.mean(gyr, 0), np.std(gyr, 0)

    ask("Stand PIP upright on a flat table, hands off, then press Enter")
    a_up, g_bias, g_noise = still()
    ask("Now lay PIP flat on its BACK (face up), hands off, then press Enter")
    a_back, g2, _ = still()
    # the accelerometer feels "up": upright it reads body +z, on its back it reads body -y (the front)
    z = a_up / np.linalg.norm(a_up)
    front = a_back / np.linalg.norm(a_back)
    y = -front - (-front @ z) * z
    y /= np.linalg.norm(y)
    x = np.cross(y, z)
    M = np.stack([x, y, z])                    # rows: body axes written in chip axes
    bias = M @ ((g_bias + g2) / 2)
    print("axis map (body = M @ chip):\n", np.round(M, 3))
    print("gyro offsets (deg/s):", np.round(np.degrees(bias), 3), " noise", np.round(np.degrees(g_noise), 3))
    save_calibration(dict(imu_axes=np.round(M, 4).tolist(), gyro_bias=np.round(bias, 5).tolist()))


def laser():
    from ..hw import open_robot
    from ..vision.depth import LaserRanger
    robot = open_robot("real", want=("camera", "laser", "sonar"))
    if "laser" in robot.missing or "camera" in robot.missing:
        print("needs the camera and the laser:", robot.missing)
        return
    print("Put PIP square-on to a plain wall.  At each distance, measure from the lens to the wall.")
    print("Nobody in front of PIP: the laser flashes.  Empty distance to finish (4 or more is best).")
    ranger = LaserRanger(cal=dict(LaserRanger().cal, fit=None))
    cols, dists, rows = [], [], []
    while True:
        a = ask("  distance in cm:")
        if not a:
            break
        d = float(a) / 100.0
        found = []
        for _ in range(5):
            off = robot.camera.frame(fresh=True)
            robot.laser.pulse(0.05)
            on = robot.camera.frame(fresh=True)
            time.sleep(0.06)
            off2 = robot.camera.frame(fresh=True)
            # search the whole picture height the first time (the dot's row isn't known yet)
            ranger.band = 240 if not rows else 14
            dot = ranger.find_dot(on, off, off2)
            if dot:
                found.append(dot)
            time.sleep(0.25)
        if not found:
            print("    no dot found: darker room, or closer")
            continue
        x = float(np.median([f[0] for f in found]))
        y = float(np.median([f[1] for f in found]))
        sonar = robot.sonar.read() if "sonar" not in robot.missing else None
        print(f"    dot at column {x:.1f}, row {y:.1f}" + (f"; ultrasonic says {sonar * 100:.0f} cm" if sonar else ""))
        cols.append(x)
        dists.append(d)
        rows.append(y)
        ranger.cal["row"] = float(np.median(rows))
    if len(cols) >= 2:
        fit = LaserRanger.fit(cols, dists)
        pred = [1.0 / (fit[0] * x + fit[1]) for x in cols]
        for d, p in zip(dists, pred):
            print(f"    {d * 100:5.0f} cm -> {p * 100:5.1f} cm")
        save_calibration(dict(laser=dict(fit=fit, row=float(np.median(rows)))))
    robot.close()


def light():
    from ..hw import open_robot
    from ..vision.scene import Light
    robot = open_robot("real", want=("camera",))
    lt = Light()

    def level(secs=3.0):
        vals = []
        t0 = time.time()
        while time.time() - t0 < secs:
            img = robot.camera.frame()
            m = getattr(robot.camera, "meta", {}) or {}
            lt.update(img, m.get("ExposureTime"), m.get("AnalogueGain"))
            vals.append(lt.level)
        return float(np.median(vals))

    ask("Room lights ON as usual in the evening, PIP looking into the room. Enter")
    on = level()
    ask("Now switch the lights OFF (curtains as at night). Enter")
    off = level()
    dark = off + 0.35 * (on - off)
    print(f"light level on {on:.2f}, off {off:.2f}: 'dark' below {dark:.2f}")
    save_calibration(dict(light=dict(dark_level=round(dark, 3), on=round(on, 3), off=round(off, 3))))
    robot.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("part", choices=["servos", "imu", "laser", "light"])
    a = ap.parse_args()
    dict(servos=servos, imu=imu, laser=laser, light=light)[a.part]()


if __name__ == "__main__":
    main()
