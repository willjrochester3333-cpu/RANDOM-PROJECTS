"""
config.py - PIP Mini's fixed numbers: joints, servo channels, angles, pins and sizes.

Everything here comes from docs/WIRING.md and the 3-D model (sim/pip3d.xml).  Numbers that
differ from robot to robot (each servo's direction and trim) live in calibration.json, written
by `python3 -m pipmini.tools.calibrate` on the Pi.
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.join(os.path.dirname(HERE), "models")
USER_DIR = os.environ.get("PIP_HOME", os.path.expanduser("~/.config/pipmini"))   # what PIP learns at home
CALIBRATION = os.environ.get("PIP_CALIBRATION", os.path.join(USER_DIR, "calibration.json"))

# ------------------------------------------------------------------ joints and servo channels
# joint order used everywhere in pipmini (the same order as the physics model's actuators)
JOINTS = ["hip_yaw.L", "hip_roll.L", "hip_pitch.L", "knee.L", "ankle.L", "arm.L",
          "hip_yaw.R", "hip_roll.R", "hip_pitch.R", "knee.R", "ankle.R", "arm.R",
          "neck_pitch", "head_pitch", "head_yaw", "jaw"]
LEG_JOINTS = ["hip_yaw.L", "hip_roll.L", "hip_pitch.L", "knee.L", "ankle.L",
              "hip_yaw.R", "hip_roll.R", "hip_pitch.R", "knee.R", "ankle.R"]
LEG_INDEX = [JOINTS.index(j) for j in LEG_JOINTS]

# PCA9685 channel of each joint (docs/WIRING.md section 2)
CHANNEL = {"hip_yaw.L": 0, "hip_roll.L": 1, "hip_pitch.L": 2, "knee.L": 3, "ankle.L": 4,
           "hip_yaw.R": 5, "hip_roll.R": 6, "hip_pitch.R": 7, "knee.R": 8, "ankle.R": 9,
           "neck_pitch": 10, "head_pitch": 11, "head_yaw": 12, "jaw": 13, "arm.L": 14, "arm.R": 15}

# joint angle (deg) when the servo is centred (1.5 ms pulse): fit each horn at this angle
CENTRE = {"hip_yaw": 0.0, "hip_roll": 0.0, "hip_pitch": -10.0, "knee": -40.0, "ankle": 20.0,
          "neck_pitch": 50.0, "head_pitch": 40.0, "head_yaw": 0.0, "jaw": 0.0, "arm": 60.0}

# servo travel (deg), then the tighter limits where printed parts touch (docs/DESIGN.md 3)
TRAVEL = {"hip_yaw": (-25, 25), "hip_roll": (-20, 20), "hip_pitch": (-100, 80), "knee": (-130, 50),
          "ankle": (-70, 110), "arm": (-30, 150), "neck_pitch": (-40, 140), "head_pitch": (-50, 130),
          "head_yaw": (-80, 80), "jaw": (0, 25)}
HEAD_TUCK_MAX = 150.0      # neck pitch + head pitch
NECK_MIN, NECK_MAX, HEADP_MAX = -15.0, 110.0, 65.0
HIP_MIN, HIP_MAX = -95.0, 70.0

# ------------------------------------------------------------------ servos
SERVO_HZ = 50              # PCA9685 pulse rate; also the motion loop rate
PCA9685_ADDR = 0x40
US_PER_DEG = 1000.0 / 90.0  # SG90: 1.0 ms span per 90 deg (0.5-2.5 ms over 180 deg)
PULSE_MIN_US, PULSE_MAX_US = 500.0, 2500.0
STALL_NM = {"SG90": 1.8 * 0.0981, "SG90 clone": 1.3 * 0.0981, "MG90S": 2.2 * 0.0981}
SPEED_S_PER_60 = {"SG90": 0.10, "SG90 clone": 0.12, "MG90S": 0.08}

# ------------------------------------------------------------------ leg geometry (m, from sim/pip3d.xml)
# robot frame: x = robot's left, y = robot's back (forward is -y), z = up
HIP_PITCH_FROM_ROLL = {"L": (0.0083, 0.0155, -0.0015), "R": (-0.0083, 0.0155, -0.0015)}
THIGH = (0.0187, -0.0298)          # (y, z) knee from hip pitch
SHIN = (-0.0154, -0.0336)          # (y, z) ankle from knee
STAND_HEIGHT = 0.0943              # hip-yaw axis above the floor, standing in the rest pose
FOOT = dict(length=0.048, width=0.0416, inner_x=0.0184, outer_x=0.060, toe_y=-0.018, heel_y=0.030)
MASS_KG = 0.709

# ------------------------------------------------------------------ sensors and outputs
I2C_BUS = 1                # PCA9685 and MPU-6050 (pins 3 and 5)
MPU6050_ADDR = 0x68
SONAR_TRIG, SONAR_ECHO = 23, 24        # GPIO numbers (pins 16 and 18)
LASER_GPIO = 25                        # pin 22, through the MOSFET board
SERVO_OE_GPIO = 17                     # pin 11: PCA9685 output enable (low = on)
LED_SPI = "/dev/spidev0.0"             # strip DIN on pin 19
LED_COUNT = int(os.environ.get("PIP_LED_COUNT", "12"))
LED_ORDER = os.environ.get("PIP_LED_ORDER", "GRB")
LED_BRIGHTNESS = 0.3                   # cap (docs/WIRING.md)
OLED_BUS, OLED_ADDR = 2, 0x3C

# camera: OV5647 at 640 x 480; laser 25 mm beside the lens, pointing straight ahead
CAMERA_SIZE = (640, 480)
CAMERA_FOCAL_PX = 635.0                # calibrate with python3 -m pipmini.tools.calibrate laser
LASER_BASELINE_M = 0.025
LASER_SIDE = +1                        # +1: the dot moves right of centre as targets come nearer

AUDIO_RATE = 16000


def load_calibration(path=CALIBRATION):
    """per-servo direction (+1/-1) and trim (us); defaults until calibrate has been run"""
    cal = {"direction": {j: 1 for j in JOINTS}, "trim_us": {j: 0.0 for j in JOINTS},
           "focal_px": CAMERA_FOCAL_PX, "servo_model": "SG90"}
    # mirrored servos: the right-hand leg servos face the other way in their pockets
    for j in ("hip_yaw.R", "hip_roll.R", "hip_pitch.R", "knee.R", "ankle.R", "arm.R"):
        cal["direction"][j] = -1
    if path and os.path.exists(path):
        with open(path) as f:
            saved = json.load(f)
        for k, v in saved.items():
            if isinstance(v, dict) and k in cal:
                cal[k].update(v)
            else:
                cal[k] = v
    return cal


def kind(joint):
    """'hip_pitch.L' -> 'hip_pitch'"""
    return joint.split(".")[0]


def clamp_pose(t):
    """clip a pose {joint: deg} to the servo travel and the measured clearance limits"""
    t = dict(t)
    if "neck_pitch" in t or "head_pitch" in t:
        n = min(max(t.get("neck_pitch", 0.0), NECK_MIN), NECK_MAX)
        h = min(t.get("head_pitch", 0.0), HEADP_MAX)
        if n + h > HEAD_TUCK_MAX:
            k = HEAD_TUCK_MAX / (n + h)
            n, h = n * k, h * k
        t["neck_pitch"], t["head_pitch"] = n, h
    for s in ("L", "R"):
        hp, kn = f"hip_pitch.{s}", f"knee.{s}"
        if hp in t:
            t[hp] = min(max(t[hp], HIP_MIN), HIP_MAX)
            if kn in t:
                if t[hp] < -70.0:
                    t[kn] = max(t[kn], -40.0)
                elif t[hp] < -40.0:
                    t[kn] = max(t[kn], -70.0)
    for j, v in t.items():
        lo, hi = TRAVEL[kind(j)]
        t[j] = min(max(v, lo), hi)
    return t
