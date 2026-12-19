"""Draw docs/wiring.png, the wiring picture without the servos.

Every coordinate is placed by hand to match WIRING.md; change both together.
  python3 wd_build.py /tmp/wiring.svg
  node render.js /tmp/wiring.svg /tmp/wiring.png 2     # needs Playwright and Chromium
The committed PNG was then cut to 256 colours with Pillow (quantize, no dithering).
"""
import sys
import wd_lib as L
from wd_lib import add, t, rect, circ, wago, C, INK, MUTED, BG
import wd_header, wd_left, wd_right

W, H = 2100, 1440

def legend(x, y):
    t(x, y, "Wire colours", 16, 700)
    items = [("v74", "7.4 V from the battery"), ("v5", "5 V"), ("v33", "3.3 V"), ("gnd", "GND (ground)"),
             ("sda", "SDA: I²C data"), ("scl", "SCL: I²C clock"), ("oe", "OE: all servos off"),
             ("din", "LED strip data"), ("trig", "Trig"), ("echo", "Echo"), ("las", "laser on/off (GPIO 25)"),
             (None, "dashed: optional screen")]
    for i, (c, s) in enumerate(items):
        cx, cy = x + (i // 4) * 250, y + 28 + (i % 4) * 26
        da = ' stroke-dasharray="10 6"' if c is None else ""
        col = C["sda"] if c is None else C[c]
        add(f'<path d="M{cx},{cy - 4} L{cx + 40},{cy - 4}" stroke="{col}" stroke-width="5" '
            f'stroke-linecap="round"{da}/>')
        t(cx + 52, cy, s, 13)
    yy = y + 146
    wago(x + 17, yy - 4, "W1")
    t(x + 44, yy, "WAGO 221 lever connector (W0 to W8)", 13)
    circ(x + 330, yy - 4, 10, "#cfd4da", "#ffffff", 1)
    t(x + 348, yy, "grey pin: spare", 13)
    t(x, yy + 28, "“pin 16” means the header's pin number 16 (count them on the board), not GPIO 16.", 13, 600)
    t(x, yy + 48, "Chips' pin order differs between boards: always go by the labels printed next to the pins.", 13, 400, MUTED)

def pi_sketch(x, y):
    t(x, y, "Which end is pin 1?", 16, 700)
    bx, by = x, y + 16
    rect(bx, by, 250, 150, "#e3efe7", "#2f6f4f", 2, 10)
    rect(bx + 12, by + 8, 190, 22, "#2b2f36", "none", 0, 3)
    for i in range(20):
        circ(bx + 19 + i * 9.4, by + 14, 2.6, "#d4a017")
        circ(bx + 19 + i * 9.4, by + 24, 2.6, "#d4a017")
    circ(bx + 19, by + 24, 5, C["v33"], "#ffffff", 1.5)
    add(f'<path d="M{bx + 19},{by + 30} L{bx + 19},{by + 62}" stroke="{INK}" stroke-width="1.5"/>')
    t(bx + 26, by + 58, "pin 1 (inner row)", 12, 700)
    t(bx + 26, by + 74, "pin 2 is beside it, on the edge", 12, 400, MUTED)
    rect(bx + 214, by + 40, 44, 100, "#cfd4da", "#5f6670", 1.2, 4)
    t(bx + 236, by + 86, "USB", 11, 700, INK, "middle")
    t(bx + 236, by + 101, "LAN", 11, 700, INK, "middle")
    t(bx + 270, by + 70, "the USB and", 12, 400, MUTED)
    t(bx + 270, by + 86, "network sockets", 12, 400, MUTED)
    t(bx + 270, by + 102, "are at this end", 12, 400, MUTED)

def build():
    add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
        f'font-family="Inter, DejaVu Sans, sans-serif">')
    add(f'<rect width="{W}" height="{H}" fill="{BG}"/>')
    t(40, 58, "PIP Mini wiring, without the servos", 32, 800)
    t(40, 90, "Every jumper and lead except the 16 servo plugs, which go on the servo board's channels 0–15 "
              "(wiring guide, section 2).", 15, 400, MUTED)
    t(40, 112, "The Pi's header is drawn opened up so that wires can reach both rows: on the board the "
               "two rows sit side by side, pin 1 next to pin 2.", 15, 400, MUTED)
    wd_header.header()
    wd_left.cards()
    wd_right.cards()
    wd_right.wires()
    wd_left.wires()
    wd_right.last_wires()
    wd_left.tags()
    wd_right.tags()
    legend(40, 1206)
    pi_sketch(860, 1206)
    add('</svg>')
    open(sys.argv[1], "w").write("\n".join(L.out))

build()
