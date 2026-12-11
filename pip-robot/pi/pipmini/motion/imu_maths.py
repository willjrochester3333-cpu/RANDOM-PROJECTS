"""
imu_maths.py - turn the IMU's gravity direction and gyro into lean angles and lean rates.

Body axes (the same as the 3-D model): x = PIP's left, y = PIP's back, z = up.
"""
import numpy as np


def tilt_and_rates(grav, gyro):
    """grav: gravity direction in body axes (n, 3), about (0, 0, -1) when upright;
    gyro: body rates (n, 3) in rad/s.
    Returns lean forward, lean left (deg) and pitch rate forward, roll rate left (deg/s)."""
    grav = np.atleast_2d(grav)
    gyro = np.atleast_2d(gyro)
    fwd = np.degrees(np.arcsin(np.clip(-grav[:, 1], -1, 1)))
    left = np.degrees(np.arcsin(np.clip(grav[:, 0], -1, 1)))
    return fwd, left, np.degrees(gyro[:, 0]), np.degrees(gyro[:, 1])
