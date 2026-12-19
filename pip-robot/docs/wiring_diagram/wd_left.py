# Left of the header: IMU, servo board, LED strip, laser switch, the optional screen.
from wd_lib import add, t, rect, circ, wire, tag, card, pin, wago, C, MUTED, INK
from wd_header import ry, ODD_OUT, ODD_IN, EVEN_IN

# lanes in the header's middle channel, and the levels of the channel under the header
LANE = {7: 1002, 17: 1018, 22: 1108, 30: 1124, 34: 1140}
LEVEL = {7: 1036, 17: 1060, 22: 1084, 30: 1108, 34: 1132, "hc": 1160}

def cards():
    # MPU-6050
    card(40, 344, 180, 164, "MPU-6050", ["IMU · I²C 0x68"], ty=452)
    for y, s in ((360, "VCC"), (392, "SDA"), (424, "SCL"), (488, "GND")):
        pin(220, y, s, "l")
    # PCA9685, servo plugs left off
    rect(320, 300, 280, 256, "#ffffff", "#8b939c", 1.6, 12)
    t(460, 410, "PCA9685", 18, 700, INK, "middle")
    t(460, 429, "servo board · I²C 0x40", 12, 400, MUTED, "middle")
    for y, s in ((328, "V+"), (360, "VCC"), (392, "SDA"), (424, "SCL"), (456, "OE"), (488, "GND")):
        pin(600, y, s, "l")
        pin(320, y, s, "r")
    t(598, 293, "1st end header", 11, 600, MUTED, "end")
    t(322, 293, "2nd end header", 11, 600, MUTED, "start")
    rect(428, 289, 74, 22, "#2f855a", "#1f5f3f", 1.2, 4)          # screw terminal
    for x in (448, 482):
        circ(x, 300, 6, "#d1d5db", "#4b5563", 1)
    t(448, 326, "V+", 11, 700, INK, "middle")
    t(482, 326, "GND", 11, 700, INK, "middle")
    for i in range(16):                                             # servo headers, unused here
        x = 346 + i * 15.3
        for j in range(3):
            add(f'<rect x="{x:.1f}" y="{496 + j * 9}" width="7" height="7" rx="1" fill="#d5d9de"/>')
    t(460, 545, "servo plugs 0–15 go here (not shown)", 11, 500, MUTED, "middle", italic=True)
    # LED strip and its WAGOs
    card(40, 596, 190, 104, "LED strip", ["5 V addressable", "(WS2812B)"], ty=628)
    for y, s in ((616, "5V"), (648, "DIN"), (680, "GND")):
        pin(230, y, s, "l")
    for y, s in ((616, "W5"), (648, "W7"), (680, "W6")):
        wago(285, y, s)
    # MOSFET board and laser
    rect(360, 690, 220, 110, "#ffffff", "#8b939c", 1.6, 12)
    t(470, 728, "MOSFET board", 16, 700, INK, "middle")
    t(470, 746, "DFR0457", 12, 400, MUTED, "middle")
    pin(360, 712, "VIN +", "r"); pin(360, 744, "VIN −", "r")
    pin(580, 712, "+", "l"); pin(580, 744, "−", "l"); pin(580, 776, "D", "l")
    pin(440, 800, "VOUT +", "a"); pin(500, 800, "VOUT −", "a")
    card(380, 850, 180, 80, "Laser", ["Class 2 or below"], tx=470, ty=896, anchor="middle")
    pin(440, 850, "red", "b"); pin(500, 850, "black", "b")
    # optional screen and its WAGO
    card(630, 792, 160, 192, "Screen", ["optional", "0.91-inch OLED", "I²C bus 2"], dash=True, ty=852)
    pin(790, 808, "SCL", "l"); pin(790, 968, "GND", "l")
    pin(653, 984, "VCC", "a"); pin(720, 984, "SDA", "a")
    wago(653, 1012, "W8")

def to_gap(start, p, color, dash=False):
    """start: list of points down to just above the level; then along the level and up the lane."""
    x, lv, ln = start[-1][0], LEVEL[p], LANE[p]
    end = ODD_IN if p % 2 else EVEN_IN
    wire(start + [(x, lv), (ln, lv), (ln, ry(p)), (end, ry(p))], color, dash)

def wires():
    # IMU to the servo board's 2nd end header
    for y, c in ((360, "v33"), (392, "sda"), (424, "scl"), (488, "gnd")):
        wire([(220, y), (320, y)], C[c])
    # servo board's 1st end header to the Pi
    for y, c, p in ((360, "v33", 1), (392, "sda", 3), (424, "scl", 5), (488, "gnd", 9)):
        wire([(600, y), (ODD_OUT, y)], C[c])
    wire([(600, 456), (616, 456), (616, 520), (ODD_OUT, 520)], C["oe"])
    # 5 V from the 2nd end header round to W5
    wire([(320, 328), (24, 328), (24, 584), (285, 584), (285, 604)], C["v5"])
    # LED strip
    wire([(230, 616), (268, 616)], C["v5"])
    wire([(230, 648), (268, 648)], C["din"])
    wire([(230, 680), (268, 680)], C["gnd"])
    wire([(302, 648), (ODD_OUT, 648)], C["din"])
    wire([(302, 616), (330, 616), (330, 712), (360, 712)], C["v5"])        # W5 to VIN +
    to_gap([(302, 680), (314, 680)], 34, C["gnd"])                          # W6 to pin 34
    # MOSFET board
    wire([(580, 744), (ODD_OUT, 744)], C["gnd"])                            # − to pin 25
    to_gap([(360, 744), (345, 744)], 30, C["gnd"])                          # VIN − to pin 30
    to_gap([(580, 776), (608, 776)], 22, C["las"])                          # D to pin 22
    wire([(440, 800), (440, 850)], C["v5"])
    wire([(500, 800), (500, 850)], C["gnd"])
    wire([(600, 328), (660, 328), (660, 712), (580, 712)], C["v5"])        # + from the 1st header's V+
    # screen (optional) and W8
    wire([(790, 808), (ODD_OUT, 808)], C["scl"], dash=True)
    wire([(790, 968), (ODD_OUT, 968)], C["gnd"], dash=True)
    to_gap([(720, 984)], 7, C["sda"], dash=True)
    wire([(653, 984), (653, 1000)], C["v33"], dash=True)
    to_gap([(662, 1024)], 17, C["v33"])

def tags():
    for y, c, p in ((360, "v33", 1), (392, "sda", 3), (424, "scl", 5), (488, "gnd", 9),
                    (520, "oe", 11), (648, "din", 19), (744, "gnd", 25)):
        tag(722, y, f"pin {p}", C[c])
    for p, c in ((7, "sda"), (17, "v33"), (22, "las"), (30, "gnd"), (34, "gnd")):
        tag(878, LEVEL[p], f"pin {p}", C[c])
