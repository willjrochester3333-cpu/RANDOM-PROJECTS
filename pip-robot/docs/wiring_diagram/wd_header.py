# The Pi 5's 40-pin header, drawn opened up: odd pins on the left, even pins on the right,
# with a channel between them so a wire can reach a pin from the inside.
from wd_lib import add, t, t2, rect, circ, C, INK, MUTED, DARK_TEXT_ON

ROW0, PITCH = 360, 32
ODD_X, EVEN_X = 975, 1165
BX, BY, BW, BH = 820, 336, 500, 656          # box: x 820..1320, y 336..992
ODD_OUT, EVEN_OUT = BX, BX + BW              # wires from outside end here
ODD_IN, EVEN_IN = ODD_X + 11, EVEN_X - 11    # wires from the middle channel end here

def ry(p):
    return ROW0 + PITCH * ((p - 1) // 2)

FREE = "!"
NAMES = {
    1: "3V3 · PCA9685", 3: "SDA · PCA9685", 5: "SCL · PCA9685", 7: "SDA2 · screen",
    9: "GND · PCA9685", 11: "GPIO 17 · OE", 17: "3V3 · W8", 19: "GPIO 10 · LEDs",
    21: "!SPI: keep free", 23: "!SPI: keep free", 25: "GND · laser", 27: "!HAT ID: keep free",
    29: "SCL2 · screen", 39: "GND · screen",
    2: "5V in · W3", 4: "5V in · W3", 6: "GND · W4", 14: "GND · W4", 16: "GPIO 23 · Trig",
    18: "GPIO 24 · Echo", 20: "GND · sonar", 22: "GPIO 25 · laser", 24: "!SPI: keep free",
    26: "!SPI: keep free", 28: "!HAT ID: keep free", 30: "GND · laser", 34: "GND · LEDs",
}
COLORS = {1: C["v33"], 3: C["sda"], 5: C["scl"], 7: C["sda"], 9: C["gnd"], 11: C["oe"],
          17: C["v33"], 19: C["din"], 25: C["gnd"], 29: C["scl"], 39: C["gnd"],
          2: C["v5"], 4: C["v5"], 6: C["gnd"], 14: C["gnd"], 16: C["trig"], 18: C["echo"],
          20: C["gnd"], 22: C["las"], 30: C["gnd"], 34: C["gnd"]}

def header():
    t(BX + BW / 2, BY - 34, "Raspberry Pi 5 · 40-pin header", 19, 700, INK, "middle")
    t(ODD_X, BY - 10, "pins 1, 3 … 39", 12, 600, MUTED, "middle")
    t(EVEN_X, BY - 10, "pins 2, 4 … 40", 12, 600, MUTED, "middle")
    rect(BX, BY, BW, BH, "#ffffff", "#2b2f36", 2, 12)
    for r in range(0, 20, 2):
        add(f'<rect x="{BX + 2}" y="{ROW0 + PITCH * r - 16}" width="{BW - 4}" height="32" fill="#f1f2f4"/>')
    for cx in (ODD_X, EVEN_X):
        rect(cx - 15, BY + 8, 30, BH - 16, "#2b2f36", "none", 0, 7)
    for p in range(1, 41):
        cx, cy = (ODD_X if p % 2 else EVEN_X), ry(p)
        col = COLORS.get(p)
        if col:
            circ(cx, cy, 11, col, "#ffffff", 1.6)
            fg = INK if col in DARK_TEXT_ON else "#ffffff"
        else:
            circ(cx, cy, 11, "#cfd4da", "#ffffff", 1)
            fg = "#5f6670"
        t(cx, cy + 4, str(p), 11, 700, fg, "middle")
        nm = NAMES.get(p)
        if not nm:
            continue
        x, an = (cx - 19, "end") if p % 2 else (cx + 19, "start")
        if nm.startswith(FREE):
            t(x, cy + 4.5, nm[1:], 12, 500, "#8a9099", an, italic=True)
        else:
            a, _, b = nm.partition(" · ")
            t2(x, cy + 4.5, a, " · " + b if b else "", 13, an)
