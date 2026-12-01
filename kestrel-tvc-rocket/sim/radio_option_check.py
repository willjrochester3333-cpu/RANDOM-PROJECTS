#!/usr/bin/env python3
"""The rocket with the optional telemetry radio added later: the parts design.json marks "fitted": false (the radio,
its antenna, extension lead and cable) put back in and the nose ballast back at 51 g, flown by the current flight
code, whose motor and airframe tables are for the rocket without the radio.

    python3 radio_option_check.py [N_F35] [N_E20]      (default 300 + 100)

Runs every graded scenario case and a Monte Carlo with the same seeds and dispersions as montecarlo.py, and writes
results/radio_option_check.md and .json. If everything passes, fitting the radio needs no firmware change.
"""
import copy
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "results")
BALLAST_WITH_RADIO_G = 51.0


def radio_design():
    import kestrel.rocket as KR
    d = KR.load_design()
    added = []
    for c in d["components"]:
        if c.get("fitted") is False:
            del c["fitted"]
            added.append((c["name"], c["mass_g"]))
        if c["name"] == "nose_ballast_M3_nuts_epoxy":
            c["mass_g"] = BALLAST_WITH_RADIO_G
    return d, added


def _init():
    import kestrel.dynamics as KD
    import scenarios
    d, _ = radio_design()
    KD.load_design = lambda *a, **k: copy.deepcopy(d)
    scenarios.PLOTS = set()            # never overwrite the main suite's plots


def _scenario(case):
    import scenarios
    return scenarios.run_case(case)


def _mc(args):
    import montecarlo
    return montecarlo.run_one(args)


def margins(d):
    import kestrel.rocket as KR
    out = {}
    for motor in ("TSP-F35", "TSP-E20"):
        for pg in (0.0, 25.0, 50.0):
            r = KR.Rocket(d, KR.Motor(motor), payload_kg=pg / 1000.0)
            mp = r.mass_props(0.0)
            _, xcp = r.cn_alpha_cp(0.1)
            out[f"{motor} {pg:.0f} g"] = dict(margin_cal=(xcp - mp.z_cg) / r.D, balance_mm=mp.z_cg * 1000.0,
                                              mass_g=mp.mass * 1000.0)
    return out


def main():
    import montecarlo
    import scenarios
    from kestrel.sil import build
    n35 = int(sys.argv[1]) if len(sys.argv) > 1 else 300
    n20 = int(sys.argv[2]) if len(sys.argv) > 2 else 100
    build()
    d, added = radio_design()
    mg = margins(d)
    t0 = time.time()
    graded = [c for c in scenarios.CASES if c[4] != "fault_info"]
    jobs = [(i, "TSP-F35") for i in range(n35)] + [(100_000 + i, "TSP-E20") for i in range(n20)]
    with ProcessPoolExecutor(max_workers=os.cpu_count(), initializer=_init) as ex:
        sc = list(ex.map(_scenario, graded))
        res = {}
        for motor, out in ex.map(_mc, jobs, chunksize=4):
            res.setdefault(motor, []).append(out)
    rows, fails = [], []
    for name, desc, crit, ev in sc:
        v, notes = scenarios.verdict(crit, ev)
        if v != "PASS":
            fails.append(name)
        rows.append(dict(case=name, verdict=v, notes=notes, apogee=ev.get("apogee"), max_tilt_burn=ev.get("max_tilt_burn"),
                         landing_vz=ev.get("landing_vz"), landing_dist=ev.get("landing_dist")))
    summ = {m: montecarlo.summarise(r) for m, r in res.items()}
    js = dict(parts_added=added, nose_ballast_g=BALLAST_WITH_RADIO_G, margins=mg, scenarios=rows,
              scenario_failures=fails, montecarlo=summ, wall_s=time.time() - t0)
    with open(os.path.join(RES, "radio_option_check.json"), "w") as fh:
        json.dump(js, fh, indent=1, default=str)
    md = ["# Adding the radio later: the rocket with the radio, flown by the current firmware", "",
          "Parts put back in: " + ", ".join(f"{n} ({m:g} g)" for n, m in added) +
          f"; nose ballast {BALLAST_WITH_RADIO_G:g} g. The flight code's tables are for the rocket without the radio.", "",
          "| configuration | stability at lift-off | balance point from the tip | mass |", "|---|---|---|---|"]
    md += [f"| {k} payload | {v['margin_cal']:+.2f} cal | {v['balance_mm']:.0f} mm | {v['mass_g']:.0f} g |" for k, v in mg.items()]
    md += ["", f"Scenario cases (graded): **{len(rows) - len(fails)} of {len(rows)} pass**" +
           (": failed " + ", ".join(fails) if fails else "."), ""]
    for m, s in summ.items():
        a = s["apogee"]
        md.append(f"Monte Carlo {m}: **{round(s['success_rate'] * s['n'])} of {s['n']}** meet every normal-flight criterion; "
                  f"apogee mean {a['mean']:.0f} m (5–95 %: {a['p5']:.0f}–{a['p95']:.0f} m); max tilt in boost "
                  f"{s['max_tilt_burn']['max']:.1f}°; landing {s['landing_vz']['mean']:.1f} m/s.")
        md.append("")
    with open(os.path.join(RES, "radio_option_check.md"), "w") as fh:
        fh.write("\n".join(md))
    print("\n".join(md))
    print(f"total {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
