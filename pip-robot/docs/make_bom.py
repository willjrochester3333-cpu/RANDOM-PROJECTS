"""
make_bom.py  -  regenerate BOM.md from BOM.csv (edit the CSV, then run this).

    python make_bom.py

Tiers in the CSV:
    owned   parts you already have (Raspberry Pi 5, 9 g servos, mic, speaker, laser, LEDs)
    elec    the other electronics: counted as yours for now, priced for the total later
    build   the build's own parts to buy (filament)
    basics  workshop basics: skip any you already have
    extra   optional
"""
import csv
import os

HERE = os.path.dirname(os.path.abspath(__file__))

GROUPS = [
    ("Brain", "Brain"),
    ("Senses", "Senses"),
    ("Face", "Face and voice"),
    ("Motion", "Motion: 16 servos on one board"),
    ("Power", "Power"),
    ("Wiring", "Wiring (all plug-in)"),
    ("Mechanical", "Printing and screws"),
]
TIER = {"owned": "yours", "elec": "yours for now", "build": "buy", "basics": "basic", "extra": "optional"}

INTRO = """# PIP Mini: bill of materials

Every part PIP Mini needs, where it goes, and how it connects **without soldering**.  Parts you \
already have count as £0: the Raspberry Pi 5, the 9 g servos, the microphone, the speaker, the \
laser and the LEDs.  **For now every other electronic part counts as yours too**, so the bill \
below is the build itself: printing filament, screws and cable ties.  The electronics keep their \
prices in the list, ready for working out the total later.

Prices are single-unit UK prices including VAT, seen in December 2026 at the linked shop.  They \
change often, so check before you buy.  *Estimate* means I found no listing to check.  The same \
list is in [`BOM.csv`](BOM.csv) (regenerate this page with `python make_bom.py`).  How it all \
plugs together: [`WIRING.md`](WIRING.md).

Tiers:
- **buy**: the build's own parts.
- **basic**: workshop basics; skip any you already own.
- **yours for now**: electronics counted as yours for now, priced for the total later.
- **optional**: nice to have.
"""

AFTER_TOTALS = """## The build bill

- **One shop, no postage.**  All three filaments come from 123-3D, which delivers free in the UK \
over £30.
- **What the filament prints.**  PIP Mini's printed parts weigh about 275 g:
  - 181 g of white PLA;
  - 72 g of orange PLA;
  - 23 g of yellow TPU.

  The rest of each spool covers test prints, reprints and spare parts.  The print plan is in \
[`DESIGN.md`](DESIGN.md#shell-and-printing).
- **Cheaper, without TPU (about £37 plus basics):**
  - print the soles in orange PLA;
  - stick a [pack of rubber feet](https://www.ebay.com/itm/192216173640) (£4.69) under them for grip;
  - print the bill pads in orange PLA too.
- **Cheapest (about £21 plus basics):** print every part in white from one spool, and stick on \
the rubber feet.  PIP Mini loses its orange bill and feet but works the same.
- **TPU** prints on most printers if you go slowly (about 20–30 mm/s).  A direct-drive extruder \
makes it easiest.

## Electronics, for the total later

- Every electrical part is still in the list, with its price: **£82.72** if you bought them all \
new, before postage (plus £5 for the optional cooler).
- **Postage:** bought from all the shops linked above, it would add a lot, so group the order.  \
The PCA9685's price already includes delivery.  Maplin, which has the jumper wires, the fuse \
holder and a GY-521, delivers free over £35 (otherwise £3.49).  The generic parts (PCA9685, \
GY-521, HC-SR04, UBECs, XT60 lead, WAGOs, jumpers, USB lead) are also sold on eBay UK and Amazon \
UK, often with free delivery, at similar prices.
- **Don't skip the safety parts:** the fuse, the LiPo alarm and the balance charger.

## Parts to check before ordering

- **Your servos:** PIP Mini needs **16** positional 9 g servos (SG90 or MG90S size, 180° travel).  \
Continuous-rotation "360°" servos won't work as joints.  Metal-gear MG90S servos are better in the \
hips and knees.
- **Pins already fitted:** the GY-521 IMU must come with its header pins **soldered on**; many \
listings ship them loose.  Get a generic blue PCA9685 board, which comes with every header \
fitted, and not the Adafruit one, whose headers you solder yourself.
- **Your speaker:** the sound card takes a 2-pin **PH2.0** plug.  If your speaker has bare wires or \
another plug, join its wires to a PH2.0 pigtail lead with WAGOs (still no soldering).  The head has \
room for a round speaker up to 36 mm across and 12 mm deep; tell me its size if yours is bigger.
- **Your laser:** check its label.  Use it only if it is **Class 2 (under 1 mW)** or weaker, and \
check its voltage: PIP Mini feeds it from the 5 V servo supply through the MOSFET board.  It fits \
a printed clip for a 6 mm barrel.
- **Your LEDs:** WS2812/NeoPixel LEDs need 3 wires and give every mood its own colour.  Plain LEDs \
need a 330 Ω resistor each, and they show only one colour.
- **Your microphone:** the sound card has one built in.  A USB microphone plugs straight into the \
Pi; a bare analogue microphone module needs an ADC, so leave it out.
- **Battery:** the backpack takes a pack up to 72 × 40 × 12 mm.  Check the XT60 gender: the \
pigtail must be the opposite gender to the battery's plug.
- **Printer:** every part fits a 180 × 180 mm print bed; the biggest is the 118 mm battery door.  \
A print service would cost more than the whole build, so this assumes you have a 3D printer or \
can borrow one.
- **Tools:** small screwdrivers, a wire stripper, flush cutters and ideally a multimeter.  No \
soldering iron.
"""


def money(x):
    return f"£{x:,.2f}"


def main():
    rows = list(csv.DictReader(open(os.path.join(HERE, "BOM.csv"), newline="", encoding="utf-8")))
    for r in rows:
        r["id"], r["qty"], r["unit"] = int(r["id"]), int(r["qty"]), float(r["unit_gbp"])
    tot = {k: 0.0 for k in TIER}
    out = [INTRO]
    body = []
    for key, title in GROUPS:
        grp = sorted((r for r in rows if r["group"] == key), key=lambda r: r["id"])
        body.append(f"## {title}\n")
        body.append("| # | Part | Qty | Each | Line | Tier | Goes | Connects with |")
        body.append("|---|---|---|---|---|---|---|---|")
        for r in grp:
            name = f"[{r['part']}]({r['source']})" if r["source"] else r["part"]
            note = r["price_note"]
            if r["tier"] == "owned":
                each, line = "yours", "£0"
            else:
                each = money(r["unit"])
                if note:
                    each += f" *({note})*"
                line = money(r["unit"] * r["qty"])
                tot[r["tier"]] += r["unit"] * r["qty"]
            if r["tier"] in ("elec", "extra"):
                line = f"*{line}*"
            body.append(f"| {r['id']} | {name} | {r['qty']} | {each} | {line} | {TIER[r['tier']]} | "
                        f"{r['where_it_goes']} | {r['connection_no_solder']} |")
        body.append("")
    allnew = tot["build"] + tot["basics"]
    out += ["## Totals\n",
            "| | Total |",
            "|---|---|",
            f"| **The build**: white and orange PLA, yellow TPU, from one shop with free delivery | "
            f"**{money(tot['build'])}** |",
            f"| Workshop basics: M2 screws and cable ties (skip any you already have) | {money(tot['basics'])} |",
            f"| **The build, everything new** | **{money(allnew)}** |",
            f"| *Electronics: counted as yours for now* (if all bought new, before postage) | "
            f"*{money(tot['elec'])}* |",
            f"| *Optional: Raspberry Pi Active Cooler, if your Pi 5 has none* | *+{money(tot['extra'])}* |",
            "",
            "Your own parts (Raspberry Pi 5, 16 × 9 g servos, microphone, speaker, laser, LEDs) count "
            "as £0.  The electronics' prices are in *italics*: they are not in the build total.\n"]
    out += body
    out.append(AFTER_TOTALS)
    with open(os.path.join(HERE, "BOM.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(out))
    print(f"BOM.md: {len(rows)} lines; build {money(tot['build'])}, basics {money(tot['basics'])}, "
          f"build everything new {money(allnew)}, electronics for later {money(tot['elec'])}, "
          f"optional {money(tot['extra'])}")


if __name__ == "__main__":
    main()
