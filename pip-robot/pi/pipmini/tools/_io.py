"""helpers shared by the tools: questions, saving calibration"""
import json
import os

from .. import config as C


def ask(prompt, default=None):
    try:
        a = input(prompt + (f" [{default}] " if default is not None else " ")).strip()
    except EOFError:
        a = ""
    return a or ("" if default is None else str(default))


def yes(prompt, default="y"):
    return ask(prompt + " (y/n)", default).lower().startswith("y")


def save_calibration(update, path=C.CALIBRATION):
    """merge `update` into calibration.json (keeps everything else)"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    cal = {}
    if os.path.exists(path):
        with open(path) as f:
            cal = json.load(f)
    for k, v in update.items():
        if isinstance(v, dict) and isinstance(cal.get(k), dict):
            cal[k].update(v)
        else:
            cal[k] = v
    with open(path, "w") as f:
        json.dump(cal, f, indent=1)
    print(f"saved to {path}")
    return cal
