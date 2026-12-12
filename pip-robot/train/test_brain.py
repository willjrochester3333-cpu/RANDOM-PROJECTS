"""
test_brain.py - the whole of PIP (pi/pipmini/brain.py) living in simulated rooms (simrobot.py)

Every scenario runs the real brain - motion, vision, ears, voice, feelings and behaviour - in sim
time on a simulated body, in a different random room each time, with voices PIP never heard in
training.  Each scenario has a pass check:

  greet      someone stands 0.8-1.5 m away: PIP notices, says hello once, doesn't repeat it
  command    "hey PIP" then a command (walk, turn, sit, dance, questions): understood and done
  toy        a toy on the floor nearby: PIP notices it and goes towards it
  lights     the room goes dark: PIP notices and gets sleepy / goes to sleep
  shove      a hard push: PIP stays up, or falls safely, asks for help, and thanks you after
  quiet      nobody there for 40 s: PIP must not wake itself up with its own voice

Across all of them PIP must stay cheerful (pleasure never below the floor, mostly happy).

    python3 test_brain.py --runs 3          # writes pi/models/brain_test.json
"""
import argparse
import json
import math
import os
import random
import sys
import time
import traceback
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import simrobot as S  # noqa: E402  (sets the render and maths-thread settings first)
import numpy as np  # noqa: E402
from test_voice import BODY  # noqa: E402
from pipmini import config as C  # noqa: E402
from pipmini.brain import Brain  # noqa: E402

COMMANDS = [
    ("walk forward", "walk_forward"), ("walk forward please", "walk_forward"), ("turn left", "turn_left"),
    ("turn right", "turn_right"), ("sit down", "sit_down"), ("can you dance", "dance"),
    ("what can you see", "what_do_you_see"), ("what's your name", "name"), ("how are you", "how_are_you"),
    ("come here", "come_here"), ("you're a good boy", "praise"), ("tell me a joke", "tell_joke"),
]


WALK = os.environ.get("PIP_WALK", "auto")        # walking model; --walk sets it (workers inherit it)


def can_stand(r, dist, side, z):
    """someone could stand dist metres ahead of PIP (not in the furniture), and PIP could see their
    head from where it stands (nothing tall in between)"""
    p = r.room_point_ahead(dist, side)
    if not all(np.hypot(p[0] - c[0], p[1] - c[1]) > rad + 0.2 for c, rad in r.room.keepout):
        return False
    eye, _ = r.eye_pose()
    d = np.array([p[0], p[1], z]) - eye
    L = float(np.linalg.norm(d))
    hit, _ = r.room.ray(eye, d / L, toys=False)
    return hit is None or hit > L - 0.15


def make(seed, people=(), toys=(), ears=True):
    r = S.SimRobot(seed=seed)
    for _ in range(40):
        r.start = np.array(S.free_start(r.room, r.rng, clear=1.6))
        if all(can_stand(r, *p) for p in people):
            break
    for kind, dist, side in toys:
        r.put_toy(kind, r.room_point_ahead(dist, side)[:2])
    for dist, side, z in people:
        r.add_person(r.room_point_ahead(dist, side)[:2], head_z=z)
    b = Brain(r, clock=r.clock, voice_engine="espeak", use_ears=ears, motion_model=WALK)
    return r, b


def run(r, b, secs, until=None, log=None):
    t_end = r.t + secs
    while r.t < t_end:
        b.sim_step()
        if log is not None and abs(r.t / 0.1 - round(r.t / 0.1)) < 1e-6:
            log.append(b.emotions.pad()[0])
        if until is not None and until():
            break


def said(b, t0=0.0):
    return [x for x in b.trace if x[1] == "say" and x[0] >= t0]


def events(b, kind, t0=0.0):
    return [x for x in b.trace if x[1] in ("event", "ears", "behaviour") and kind in str(x[2]) and x[0] >= t0]


# ------------------------------------------------------------------------------ scenarios
def greet(seed, pads):
    rng = np.random.default_rng(seed)
    dist, side = rng.uniform(0.8, 1.5), rng.uniform(-0.4, 0.4)
    z = rng.choice([0.45, 0.7, 1.0, 1.45])               # sitting on the floor .. standing adult
    r, b = make(seed, people=[(dist, side, z)], ears=False)
    run(r, b, 25.0, log=pads)
    hello = [x for x in said(b) if "friend" in x[2].lower() or "hello" in x[2].lower() or "hi " in x[2].lower()
             or "met" in x[2].lower()]
    seen = events(b, "face_seen")
    ok = len(seen) >= 1 and len(hello) >= 1 and len(hello) <= 1 and r.upright() > 0.8
    r.close()
    return dict(ok=bool(ok), person=dict(dist=round(dist, 2), side=round(side, 2), head_height=float(z)),
                faces_seen=len(seen), hellos=len(hello), first_seen=seen[0][0] if seen else None)


def command(seed, pads):
    rng = np.random.default_rng(seed)
    text, want = COMMANDS[seed % len(COMMANDS)]
    r, b = make(seed, ears=True)
    run(r, b, 3.0, log=pads)
    # like a person would, wait for PIP to finish what it is saying (it doesn't listen meanwhile)
    run(r, b, 8.0, log=pads, until=lambda: not b.voice.busy(0.5))
    x0, y0, h0 = r.pose2d()
    t_say = r.t + 0.5
    import voicesim as VS
    voice = VS.random_voice(rng, "test")                # one person says both, in a voice PIP never trained on
    loud = rng.uniform(0.2, 0.5)
    n = r.say_to_pip("hey pip", at=t_say, voice=voice, loudness=loud)
    r.say_to_pip(text, at=t_say + n + rng.uniform(0.4, 0.9), voice=voice, loudness=loud * rng.uniform(0.85, 1.15))
    run(r, b, 14.0, log=pads)
    heard = [x for x in b.trace if x[1] == "heard"]
    got = heard[-1][2].split(" -> ")[-1] if heard else None
    x1, y1, h1 = r.pose2d()
    moved = math.hypot(x1 - x0, y1 - y0)
    turned = math.degrees(math.atan2(math.sin(h1 - h0), math.cos(h1 - h0)))
    did = {"walk_forward": moved > 0.05, "come_here": moved > 0.05, "turn_left": turned > 20,
           "turn_right": turned < -20, "sit_down": any(x[2] == "sit" for x in b.trace if x[1] == "mode") or
           b.motion.mode in ("sit", "rise") or b.motion.sit_k > 0.3,
           "dance": bool(events(b, "dance"))}.get(want, bool(said(b, t_say + 1.0)))
    woke = bool(events(b, "wake_word"))
    ok = got == want and did and r.upright() > 0.8
    # a probable mishearing should make PIP ask again rather than do the wrong thing
    asked = any("again" in x[2].lower() or "catch" in x[2].lower() for x in said(b, t_say))
    wrong = got is not None and got != want and got in BODY and not asked
    r.close()
    return dict(ok=bool(ok), said=text, wanted=want, wake_heard=woke, understood=got, done=bool(did),
                asked_again=bool(asked), wrong_action=bool(wrong),
                moved_cm=round(moved * 100, 1), turned_deg=round(turned, 1), heard=[h[2] for h in heard])


def toy(seed, pads):
    rng = np.random.default_rng(seed)
    kind = ["ball", "duck", "teddy", "block", "car"][seed % 5]
    dist, side = rng.uniform(0.35, 0.7), rng.uniform(-0.15, 0.15)
    r, b = make(seed, toys=[(kind, dist, side)], ears=False)
    t = [x for x in r.room.toys if x["kind"] == kind][0]
    toy_xy = r.room.d.mocap_pos[t["mocap"]][:2].copy()

    def gap():
        pos, _ = r.eye_pose()
        return float(np.linalg.norm(pos[:2] - toy_xy))
    g0 = gap()
    run(r, b, 25.0, log=pads)
    g1 = gap()
    played = bool(events(b, "play"))
    ok = played and g1 < g0 - 0.05 and r.upright() > 0.8
    r.close()
    return dict(ok=bool(ok), toy=kind, start_gap_cm=round(g0 * 100), end_gap_cm=round(g1 * 100), played=played)


def lights(seed, pads):
    r, b = make(seed, ears=False)
    run(r, b, 5.0, log=pads)
    r.lights(0.02)                                   # lights off: a little light from outside
    t_off = r.t
    run(r, b, 25.0, log=pads)
    dark = events(b, "dark", t_off)
    slept = events(b, "sleep", t_off)
    ok = bool(dark) and bool(slept)
    r.close()
    return dict(ok=ok, noticed_after_s=round(dark[0][0] - t_off, 1) if dark else None,
                slept_after_s=round(slept[0][0] - t_off, 1) if slept else None, light=round(b.world.light, 2))


def shove(seed, pads):
    rng = np.random.default_rng(seed)
    r, b = make(seed, ears=False)
    run(r, b, 3.0, log=pads)
    a = rng.uniform(0, 2 * math.pi)
    r.push(np.array([math.cos(a), math.sin(a)]) * rng.uniform(0.25, 0.45))
    run(r, b, 6.0, log=pads)
    fell = bool([x for x in b.trace if x[1] == "say" and "fell" in x[2].lower()]) or b.motion.mode == "fallen"
    thanked = False
    if fell:
        run(r, b, 2.0, log=pads)
        r.stand_back_up()
        run(r, b, 6.0, log=pads)
        from pipmini.behaviour.talk import REPLIES
        thanked = any(x[2] in REPLIES["helped_up"] for x in said(b))     # any of its thank-yous
    ok = (not fell and r.upright() > 0.8) or (fell and thanked and r.upright() > 0.8 and b.motion.mode != "fallen")
    r.close()
    return dict(ok=bool(ok), fell=fell, thanked=thanked, mode=b.motion.mode)


def wall(seed, pads):
    """'walk forward ten steps' half a metre from a wall: PIP must stop short of it and turn away"""
    from pipmini.behaviour.world import Heard
    rng = np.random.default_rng(seed)
    r, b = make(seed, ears=False)
    hx, hy = r.room.half
    D = 0.5                                        # eye to the wall at the start
    starts = []
    for a in (0.0, math.pi / 2, math.pi, -math.pi / 2):
        f = np.array([math.sin(a), -math.cos(a), 0.0])
        for _ in range(6):
            lat = rng.uniform(-0.5, 0.5)
            if abs(f[1]) > 0.5:
                x, y = lat * hx, (-hy + D) if f[1] < 0 else (hy - D)
            else:
                x, y = (hx - D) if f[0] > 0 else (-hx + D), lat * hy
            if not all(np.hypot(x - c[0], y - c[1]) > rad + 0.3 for c, rad in r.room.keepout):
                continue                               # not in (or under) the furniture
            side = np.array([-f[1], f[0], 0.0])
            d = [r.room.ray(np.array([x, y, z]) + s * side, f, toys=False)[0]      # a corridor as wide as PIP,
                 for z in (0.01, 0.03, 0.15, 0.27) for s in (-0.07, 0.0, 0.07)]     # floor to eye: just the wall
            if all(v is not None and D - 0.1 < v < D + 0.05 for v in d) and max(d) - min(d) < 0.05:
                starts.append((x, y, a))
                break
    if not starts:
        r.close()
        return dict(ok=False, error="no clear spot facing a wall")
    r.start = np.array(starts[int(rng.integers(len(starts)))])
    r.start[:2] -= 0.04 * np.array([math.sin(r.start[2]), -math.cos(r.start[2])])   # torso sits behind the eye
    run(r, b, 3.0, log=pads)
    gaps = []

    def gap():
        pos, _ = r.eye_pose()
        f = r.body_forward()
        d = [r.room.ray(np.array([pos[0], pos[1], z]), f, toys=False)[0] for z in (0.03, 0.15, pos[2] - 0.12)]
        gaps.append(min(x if x is not None else 9.0 for x in d))
        return False
    gap()
    t0 = r.t
    b.heard_q.append(Heard(text="walk forward ten steps", intent="walk_forward", slots={"number": 10},
                           confidence=1.0, t=b.t))
    run(r, b, 16.0, log=pads, until=gap)
    stopped = events(b, "obstacle", t0)
    ok = min(gaps) > 0.06 and bool(stopped) and r.upright() > 0.8
    r.close()
    return dict(ok=bool(ok), start_gap_cm=round(gaps[0] * 100), closest_cm=round(min(gaps) * 100),
                end_gap_cm=round(gaps[-1] * 100), stopped=bool(stopped))


def quiet(seed, pads):
    r, b = make(seed, ears=True)
    run(r, b, 40.0, log=pads)
    woke = events(b, "wake_word")
    ok = not woke
    r.close()
    return dict(ok=ok, false_wakes=len(woke), things_said=len(said(b)))


SCENARIOS = dict(greet=greet, command=command, toy=toy, lights=lights, shove=shove, quiet=quiet, wall=wall)


def one_run(task):
    """one scenario run (also in a worker process): (name, i, result, pleasure samples)"""
    name, i, seed = task
    pads = []
    t1 = time.time()
    random.seed(seed)                            # the brain's own dice too: runs repeat exactly
    try:
        res = SCENARIOS[name](seed, pads)
    except Exception as e:                       # a crash is a failure, with the reason
        res = dict(ok=False, error=f"{type(e).__name__}: {e}", where=traceback.format_exc(limit=3)[-400:])
    res["seconds"] = round(time.time() - t1, 1)
    return name, i, res, pads


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--only", default=None)
    ap.add_argument("--seed", type=int, default=100)
    ap.add_argument("--out", default=os.path.join(C.MODELS, "brain_test.json"))
    ap.add_argument("--jobs", type=int, default=1, help="runs at once, in separate processes")
    ap.add_argument("--walk", choices=["auto", "A", "B"], default="auto", help="walking model")
    args = ap.parse_args()
    global WALK
    WALK = os.environ["PIP_WALK"] = args.walk
    t0 = time.time()
    results = {}
    pads = []
    tasks = []
    for name in SCENARIOS:
        if args.only and name not in args.only.split(","):
            continue
        n = args.runs * (4 if name == "command" else 1)
        for i in range(n):
            tasks.append((name, i, args.seed + 17 * i + zlib.crc32(name.encode()) % 7))   # the same rooms every time
    done = {}
    if args.jobs > 1:
        import multiprocessing as mp
        with mp.get_context("spawn").Pool(args.jobs) as pool:
            for name, i, res, p in pool.imap_unordered(one_run, tasks):
                done[(name, i)] = res
                pads += p
                print(name, i, json.dumps(res), flush=True)
    else:
        for task in tasks:
            name, i, res, p = one_run(task)
            done[(name, i)] = res
            pads += p
            print(name, i, json.dumps(res), flush=True)
    for name in dict.fromkeys(t[0] for t in tasks):
        rows = [done[k] for k in sorted(k for k in done if k[0] == name)]
        results[name] = dict(passed=sum(r["ok"] for r in rows), runs=len(rows), details=rows)
    p = np.array(pads) if pads else np.array([0.0])
    from pipmini.emotion.core import CHEER_FLOOR
    summary = {k: f"{v['passed']}/{v['runs']}" for k, v in results.items()}
    if "command" in results:
        rows = results["command"]["details"]
        summary["command_wrong_actions"] = sum(bool(r.get("wrong_action")) for r in rows)
        summary["command_asked_again"] = sum(bool(r.get("asked_again")) for r in rows)
    out = dict(test="train/test_brain.py: the whole brain on a simulated PIP in random rooms",
               walking_model=WALK, summary=summary, cheerful=dict(lowest_pleasure=round(float(p.min()), 3),
                                              mean_pleasure=round(float(p.mean()), 3),
                                              floor=CHEER_FLOOR, share_happy=round(float((p > 0.3).mean()), 3)),
               minutes=round((time.time() - t0) / 60, 1), results=results)
    if not args.only:
        with open(args.out, "w") as f:
            json.dump(out, f, indent=1)
    print(json.dumps(dict(summary=summary, cheerful=out["cheerful"], minutes=out["minutes"]), indent=1))


if __name__ == "__main__":
    main()
