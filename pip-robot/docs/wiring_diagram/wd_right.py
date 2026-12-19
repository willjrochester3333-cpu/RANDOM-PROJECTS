# Right of the header: power, the ultrasonic sensor, camera and sound.
from wd_lib import add, t, rect, wire, tag, card, pin, wago, C, MUTED, INK
from wd_header import EVEN_OUT
from wd_left import LEVEL

def cards():
    card(1450, 160, 150, 102, "UBEC B", ["5 V 3 A · servos"], tx=1525, ty=207, anchor="middle")
    pin(1450, 184, "OUT +", "r"); pin(1450, 238, "OUT −", "r")
    pin(1600, 184, "IN +", "l"); pin(1600, 238, "IN −", "l")
    card(1450, 344, 150, 166, "UBEC A", ["5 V 3 A · the Pi"], tx=1525, ty=428, anchor="middle")
    pin(1450, 376, "OUT +", "r"); pin(1450, 488, "OUT −", "r")
    pin(1600, 392, "IN +", "l"); pin(1600, 456, "IN −", "l")
    wago(1391, 376, "W3", h=60)
    wago(1391, 488, "W4", h=44)
    wago(1660, 194, "W1", h=44)
    wago(1660, 248, "W2", h=44)
    t(1660, 165, "+7.4 V", 11, 700, INK, "middle")
    t(1660, 287, "GND", 11, 700, INK, "middle")
    rect(1706, 185, 68, 18, "#fde68a", "#a16207", 1.4, 4)                 # inline blade fuse
    t(1740, 198, "7.5 A fuse", 10, 700, INK, "middle")
    wago(1812, 194, "W0")
    card(1890, 160, 180, 140, "Battery", ["2S LiPo · 7.4 V", "1000 mAh · XT60", "in the backpack"],
         tx=1924, ty=226)
    pin(1890, 194, "+", "r"); pin(1890, 248, "−", "r")
    add('<path d="M1980,300 L1980,330" stroke="#8b939c" stroke-width="2.5" stroke-dasharray="4 4"/>')
    card(1890, 330, 180, 62, "LiPo alarm", ["on the balance plug"], ty=356)
    # ultrasonic sensor
    card(1450, 538, 200, 126, "HC-SR04", ["ultrasonic sensor", "3.3 V kind only"], tx=1575, ty=588,
         anchor="middle")
    for y, s in ((552, "VCC"), (584, "Trig"), (616, "Echo"), (648, "GND")):
        pin(1450, y, s, "r")
    # plug-in parts
    card(1740, 560, 330, 92, "Camera", ["300 mm Pi 5 camera cable into the", "Pi's connector marked CAM/DISP 0"])
    card(1740, 672, 330, 112, "USB sound card", ["30 cm USB extension into a USB 2 port",
         "(black, not the blue USB 3 ones)", "speaker into its PH2.0 socket"])
    rect(1740, 804, 330, 124, "#fff7ed", "#ea580c", 1.6, 12)
    t(1754, 830, "Before the first power-up", 15, 700, "#9a3412")
    for i, s in enumerate(["Set both UBECs to 5 V and check each one", "with a meter before it touches the Pi or",
                           "the servo board. Fit the fuse last, and pull", "the battery plug when PIP isn't running."]):
        t(1754, 850 + 17 * i, s, 12, 400, INK)

def wires():
    # UBEC B along the top to the servo board's screw terminal
    wire([(1450, 184), (448, 184), (448, 289)], C["v5"])
    wire([(1450, 238), (482, 238), (482, 289)], C["gnd"])
    # battery, fuse, W1/W2, both UBECs
    wire([(1890, 194), (1829, 194)], C["v74"])
    wire([(1795, 194), (1774, 194)], C["v74"])
    wire([(1706, 194), (1677, 194)], C["v74"])
    wire([(1890, 248), (1677, 248)], C["gnd"])
    wire([(1643, 184), (1600, 184)], C["v74"])
    wire([(1643, 204), (1622, 204), (1622, 392), (1600, 392)], C["v74"])
    wire([(1643, 258), (1634, 258), (1634, 456), (1600, 456)], C["gnd"])
    wire([(1643, 238), (1600, 238)], C["gnd"])
    # UBEC A to the Pi through W3/W4
    wire([(1408, 376), (1450, 376)], C["v5"])
    wire([(1408, 488), (1450, 488)], C["gnd"])
    wire([(EVEN_OUT, 360), (1374, 360)], C["v5"])
    wire([(EVEN_OUT, 392), (1374, 392)], C["v5"])
    wire([(EVEN_OUT, 424), (1352, 424), (1352, 478), (1374, 478)], C["gnd"])
    wire([(EVEN_OUT, 552), (1340, 552), (1340, 498), (1374, 498)], C["gnd"])
    # ultrasonic sensor
    wire([(EVEN_OUT, 584), (1450, 584)], C["trig"])
    wire([(EVEN_OUT, 616), (1450, 616)], C["echo"])
    wire([(EVEN_OUT, 648), (1450, 648)], C["gnd"])

def last_wires():
    # W8 to the sensor's VCC: under everything, then round the sensor's far side
    lv = LEVEL["hc"]
    wire([(644, 1024), (644, lv), (1700, lv), (1700, 528), (1425, 528), (1425, 552), (1450, 552)], C["v33"])

def tags():
    for y, c, p in ((584, "trig", 16), (616, "echo", 18), (648, "gnd", 20)):
        tag(1386, y, f"pin {p}", C[c])
    tag(878, LEVEL["hc"], "to HC-SR04 VCC", C["v33"])
