# Small SVG helpers for the PIP Mini wiring picture.
import html, math

BG, INK, MUTED, EDGE = "#f7f6f2", "#1f2328", "#5f6670", "#8b939c"
C = dict(v74="#7f1d1d", v5="#dc2626", v33="#e07b00", gnd="#1f2328", sda="#2563eb",
         scl="#16a34a", oe="#7c8591", trig="#7c3aed", echo="#0d9488", din="#db2777",
         las="#a16207")
DARK_TEXT_ON = {C["v33"]}          # light fills that need dark text

out = []
def add(s): out.append(s)

def t(x, y, s, size=13, w=400, fill=INK, anchor="start", italic=False):
    it = ' font-style="italic"' if italic else ""
    add(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{w}" fill="{fill}" '
        f'text-anchor="{anchor}"{it}>{html.escape(s)}</text>')

def t2(x, y, a, b, size=13, anchor="start"):
    add(f'<text x="{x}" y="{y}" font-size="{size}" text-anchor="{anchor}">'
        f'<tspan fill="{INK}" font-weight="600">{html.escape(a)}</tspan>'
        f'<tspan fill="{MUTED}">{html.escape(b)}</tspan></text>')

def rect(x, y, w, h, fill="#fff", stroke=EDGE, sw=1.5, rx=10, dash=None):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" '
        f'stroke="{stroke}" stroke-width="{sw}"{d}/>')

def circ(x, y, r, fill, stroke="none", sw=1):
    add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')

def _path(pts, r=8):
    d = f"M{pts[0][0]},{pts[0][1]}"
    for i in range(1, len(pts) - 1):
        (x0, y0), (x1, y1), (x2, y2) = pts[i - 1], pts[i], pts[i + 1]
        l1, l2 = math.hypot(x1 - x0, y1 - y0), math.hypot(x2 - x1, y2 - y1)
        rr = min(r, l1 / 2, l2 / 2)
        ax, ay = x1 - (x1 - x0) / l1 * rr, y1 - (y1 - y0) / l1 * rr
        bx, by = x1 + (x2 - x1) / l2 * rr, y1 + (y2 - y1) / l2 * rr
        d += f" L{ax:.1f},{ay:.1f} Q{x1},{y1} {bx:.1f},{by:.1f}"
    return d + f" L{pts[-1][0]},{pts[-1][1]}"

def wire(pts, color, dash=False, w=4):
    """A wire with a halo, so a wire drawn later crosses earlier ones with a clear gap."""
    d = _path(pts)
    add(f'<path d="{d}" fill="none" stroke="{BG}" stroke-width="{w + 7}" stroke-linejoin="round"/>')
    da = ' stroke-dasharray="10 6"' if dash else ""
    add(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{w}" '
        f'stroke-linecap="round" stroke-linejoin="round"{da}/>')
    for x, y in (pts[0], pts[-1]):
        circ(x, y, 4.2, color, "#fff", 1.6)

def tag(x, y, s, color):
    """A 'pin 16' style label sitting on a wire, centred on (x, y)."""
    w = 7.4 * len(s) + 14
    add(f'<rect x="{x - w / 2:.1f}" y="{y - 10}" width="{w:.1f}" height="20" rx="10" '
        f'fill="#fff" stroke="{color}" stroke-width="2"/>')
    t(x, y + 4.5, s, 12, 700, INK, "middle")

def card(x, y, w, h, title, sub=(), dash=False, tx=None, ty=None, anchor="start"):
    rect(x, y, w, h, "#fff", EDGE, 1.6, 12, "8 5" if dash else None)
    tx = x + 14 if tx is None else tx
    ty = y + 26 if ty is None else ty
    t(tx, ty, title, 16, 700, INK, anchor)
    for i, s in enumerate(sub):
        t(tx, ty + 18 + 16 * i, s, 12, 400, MUTED, anchor)

def pin(x, y, label, side):
    """A pin on a card's edge; side says where the label goes: l(eft), r(ight), a(bove), b(elow)."""
    add(f'<rect x="{x - 4}" y="{y - 4}" width="8" height="8" rx="1.5" fill="#d4d4d8" '
        f'stroke="#52525b" stroke-width="1"/>')
    dx, dy, an = {"l": (-10, 4, "end"), "r": (10, 4, "start"),
                  "a": (0, -10, "middle"), "b": (0, 20, "middle")}[side]
    t(x + dx, y + dy, label, 12, 600, INK, an)

WAGO_W = 34

def wago(cx, cy, name, h=24):
    """A WAGO 221 lever connector: a clear block with an orange lever strip and its name."""
    rect(cx - WAGO_W / 2, cy - h / 2, WAGO_W, h, "#e8eef3", "#5b6b7a", 1.4, 5)
    add(f'<rect x="{cx - WAGO_W / 2 + 3}" y="{cy - h / 2 + 3}" width="{WAGO_W - 6}" height="4" '
        f'rx="1.5" fill="#f59e0b"/>')
    t(cx, cy + 6.5, name, 11, 700, INK, "middle")
