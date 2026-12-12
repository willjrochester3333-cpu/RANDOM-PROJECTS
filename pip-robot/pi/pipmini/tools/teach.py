"""
teach.py - show PIP a thing and tell it what it's called (items model C: things you teach it)

    python3 -m pipmini.tools.teach "my red mug"     hold it in front of PIP's eye, about 30 cm
    python3 -m pipmini.tools.teach --list
    python3 -m pipmini.tools.teach --forget "my red mug"
    python3 -m pipmini.tools.teach --what           what does PIP think it is?

You can also just say "hey PIP, this is my red mug" while holding it up.
"""
import argparse
import math
import time

from ..vision import objects as O


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("name", nargs="?")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--forget")
    ap.add_argument("--what", action="store_true")
    ap.add_argument("--views", type=int, default=5)
    a = ap.parse_args()
    finder = O.ItemFinder() if __import__("os").path.exists(O.MODEL_FILE) else None
    tm = O.TeachMe(finder)
    if a.list:
        print("PIP knows:", ", ".join(tm.known()) or "nothing yet")
        return
    if a.forget:
        tm.forget(a.forget)
        tm.save()
        print("forgotten:", a.forget)
        return
    from ..hw.devices import Camera
    cam = Camera()

    def look(img):
        """(box, kind, features) of the thing in the middle of the view, as the robot does it"""
        if finder is None:
            return (50, 30, 110, 90), -1, None
        dets, feats = finder.detect(img, with_features=True)
        near = [d for d in dets if math.hypot(d["centre"][0] - 80, d["centre"][1] - 60) < 40]
        if near:
            d = min(near, key=lambda d: math.hypot(d["centre"][0] - 80, d["centre"][1] - 60))
            return d["box"], d["cls"], feats
        return (50, 30, 110, 90), -1, feats            # the middle of the 160 x 120 view

    if a.what:
        img = cam.frame()
        box, kind, feats = look(img)
        print(tm.recognise(img, box, feats, kind=kind))
        return
    if not a.name:
        ap.error("give a name, e.g.  teach 'my red mug'")
    print(f"hold '{a.name}' in front of PIP's eye, turning it a little between pictures")
    for i in range(a.views):
        time.sleep(0.8)
        img = cam.frame()
        box, kind, feats = look(img)
        tm.teach(a.name, img, box, feats, kind=kind)
        seen = f" (the toy finder thinks it's a {finder.classes[kind]})" if kind >= 0 else ""
        print(f"  picture {i + 1}/{a.views}{seen}")
    tm.save()
    print("PIP now knows:", ", ".join(tm.known()))
    cam.close()


if __name__ == "__main__":
    main()
