"""
make_bom.py  -  regenerate BOM.md from BOM.csv (edit the CSV, then run this).

    python make_bom.py
"""
import csv
import os

HERE = os.path.dirname(os.path.abspath(__file__))

GROUPS = [
    ("Brain", "Brain (all the AI runs here, on the robot)"),
    ("Senses", "Senses"),
    ("Lights", "Lights and face"),
    ("Motion", "Motion: 17 smart servos on 3 buses"),
    ("Power", "Power"),
    ("Wiring", "Cables (all plug-in)"),
    ("Mechanical", "Printed parts and hardware"),
]

INTRO = """# PIP: bill of materials

Every board and part PIP needs, where it goes, and how it connects **without soldering**.  \
Prices are typical single-unit US prices as of December 2026; *estimate* means a common generic \
part whose price varies by seller.  The same list is in [`BOM.csv`](BOM.csv) for spreadsheets \
(regenerate this page with `python make_bom.py`).  How it all plugs together: [`WIRING.md`](WIRING.md).
"""

AFTER_TOTALS = """What the budget legs cost you (from [`sim/sim_report.md`](../sim/sim_report.md)): standing, \
crouching and walking are still fine, but the STS3215 is 40 % slower, so hops get smaller (about 4 mm \
of foot clearance instead of 7 mm) and fast recoveries get harder.  The leg servos are the same size, \
so the model and the printed parts do not change.  You can start cheap and swap servos later.

## Parts to check before ordering

- **Hack Pack speaker:** PIP plays sound through the ReSpeaker Lite's 2-pin JST speaker output \
(Seeed's own speaker for it is 4 Ω).  If your speaker's plug doesn't fit, join its wires to a JST \
pigtail with a WAGO 221 lever connector: still no soldering.  The head has room for a round speaker \
up to 40 mm across and 16 mm deep under the top grille; tell me its size if yours is bigger.
- **Hack Pack laser:** check the label for the class and power.  PIP's depth trick only needs a dot \
the camera can see, so use a **Class 2 (< 1 mW)** module.  If yours is Class 3R (up to 5 mW), the \
firmware pulses it at a low duty cycle, but a < 1 mW module is the safer choice around people and \
pets.  It mounts in a 6–10 mm clip beside the camera.
- **Battery size:** the backpack bay fits a pack up to 105 × 34 × 24 mm (a slim 3S 2200 mAh).  \
Measure before buying; many 2200 mAh packs are fatter.
- **Charger:** the STS3250 leg servos are rated 6–12 V and a full 3S pack is 12.6 V, so PIP's pack \
is charged to **4.00 V per cell (12.0 V)**.  Pick a balance charger that lets you set the \
end-of-charge voltage.
- **No heat-set inserts:** they're installed with a soldering iron, so the design uses self-tapping \
screws into printed bosses and captive nuts instead.
- **Tools you need:** a 3D printer (or a print service), small screwdrivers and hex keys, a wire \
stripper, flush cutters, a LiPo balance charger, and ideally a multimeter.  No soldering iron.
"""


def money(x):
    return f"${x:,.2f}"


def main():
    rows = list(csv.DictReader(open(os.path.join(HERE, "BOM.csv"), newline="", encoding="utf-8")))
    for r in rows:
        r["id"], r["qty"], r["unit"] = int(r["id"]), int(r["qty"]), float(r["unit_usd"])
    out = [INTRO]
    total = 0.0
    for key, title in GROUPS:
        grp = sorted((r for r in rows if r["group"] == key), key=lambda r: r["id"])
        out.append(f"## {title}\n")
        out.append("| # | Part | Qty | Each | Line | Goes | Connects with |")
        out.append("|---|---|---|---|---|---|---|")
        sub = 0.0
        for r in grp:
            name = f"[{r['part']}]({r['source']})" if r["source"] else r["part"]
            note = r["price_note"]
            if note == "owned":
                each, line = "owned", "—"
            else:
                each = money(r["unit"])
                if note.startswith("estimate"):
                    each += " *(estimate)*"
                elif note.startswith("$"):
                    each += f" ({note})"
                line = money(r["unit"] * r["qty"])
                sub += r["unit"] * r["qty"]
            out.append(f"| {r['id']} | {name} | {r['qty']} | {each} | {line} | {r['where_it_goes']} | "
                       f"{r['connection_no_solder']} |")
        out.append(f"\n**Subtotal: {money(sub)}**\n")
        total += sub
    # budget options: STS3215s in the legs, and the AI HAT+ 2 left for later
    leg = next(r for r in rows if r["part"].startswith("Feetech STS3250"))
    cheap = next(r for r in rows if r["part"].startswith("Feetech STS3215"))
    hat = next(r for r in rows if r["part"].startswith("Raspberry Pi AI HAT+ 2"))
    budget = total - leg["qty"] * (leg["unit"] - cheap["unit"])
    out += ["## Totals\n",
            "| Build | What changes | Approx. total |",
            "|---|---|---|",
            f"| **Full PIP** (as designed) | everything above | **{money(total)}** |",
            f"| Budget legs | {leg['qty']} × STS3215 12 V (about {money(cheap['unit']).rstrip('0').rstrip('.')} each) "
            f"instead of the STS3250s in the legs | {money(budget)} |",
            f"| Budget legs, AI HAT+ 2 later | start with the AI Camera and the Pi's CPU, add the HAT when you "
            f"want local LLM/VLM | {money(budget - hat['unit'])} |",
            "", AFTER_TOTALS]
    with open(os.path.join(HERE, "BOM.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(out))
    print(f"BOM.md: {len(rows)} lines, full {money(total)}, budget {money(budget)}, "
          f"budget without HAT {money(budget - hat['unit'])}")


if __name__ == "__main__":
    main()
