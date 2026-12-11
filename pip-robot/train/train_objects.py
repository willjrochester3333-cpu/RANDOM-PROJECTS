"""
train_objects.py - teach PIP to find and name its toys, in thousands of random simulated rooms

Item identification, model B (pi/pipmini/vision/objects.py): a small CenterNet-style network.
It marks the centre of every toy it knows on a grid over the picture and says how big the toy is.

    1. render pictures in random "train" rooms and, separately, in "test" rooms with photos,
       lights and camera faults the training never had (visionsim.py, like Isaac Replicator)
    2. train: every mistake on a training picture nudges the network (focal loss on the centre
       map, L1 on size and position); after every pass it is scored on the test rooms
    3. export NumPy weights to pi/models/objects.npz: the Pi needs no torch
    4. score the colour-blob finder (model A) on the same test rooms, for comparison

    python3 train_objects.py --train 24000 --test 2000 --epochs 14
"""
import argparse
import json
import math
import multiprocessing as mp
import os
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
from pipmini import config as C               # noqa: E402

N_CLS = 10
STRIDE = 4
GW, GH = 160 // STRIDE, 120 // STRIDE


# ---------------------------------------------------------------------------- pictures
def _render_job(args):
    seed, split, n, per_room = args
    import visionsim as V
    rng = np.random.default_rng(seed)
    imgs, boxes = np.zeros((n, V.H, V.W, 3), np.uint8), []
    i = 0
    while i < n:
        room = V.Room(rng, split=split)
        for _ in range(min(per_room, n - i)):
            s = room.shot()
            imgs[i] = s["rgb"]
            boxes.append([b[:6] for b in s["boxes"]])
            i += 1
        room.close()
    return imgs, boxes


def render_set(n, split, seed, workers, cache):
    if cache and os.path.exists(cache):
        z = np.load(cache, allow_pickle=True)
        if len(z["imgs"]) >= n:
            return z["imgs"][:n], list(z["boxes"][:n])
    per_job = 500
    jobs = [(seed * 1000 + j, split, min(per_job, n - j * per_job), 40) for j in range((n + per_job - 1) // per_job)]
    ctx = mp.get_context("spawn")
    with ctx.Pool(workers) as pool:
        out = pool.map(_render_job, jobs)
    imgs = np.concatenate([o[0] for o in out])
    boxes = [b for o in out for b in o[1]]
    if cache:
        bx = np.empty(len(boxes), dtype=object)
        bx[:] = boxes
        np.savez(cache, imgs=imgs, boxes=bx)
    return imgs, boxes


# ---------------------------------------------------------------------------- targets
def targets(boxes_list, flip=None):
    n = len(boxes_list)
    heat = np.zeros((n, N_CLS, GH, GW), np.float32)
    size = np.zeros((n, 2, GH, GW), np.float32)
    off = np.zeros((n, 2, GH, GW), np.float32)
    mask = np.zeros((n, GH, GW), np.float32)
    yy, xx = np.mgrid[0:GH, 0:GW]
    for i, boxes in enumerate(boxes_list):
        for c, x0, y0, x1, y1, px in boxes:
            if flip is not None and flip[i]:
                x0, x1 = 160 - x1, 160 - x0
            w, h = x1 - x0, y1 - y0
            cx, cy = (x0 + x1) / 2 / STRIDE, (y0 + y1) / 2 / STRIDE
            ix, iy = min(GW - 1, int(cx)), min(GH - 1, int(cy))
            s = max(0.6, math.sqrt(w * h) / STRIDE / 5)
            g = np.exp(-((xx - ix) ** 2 + (yy - iy) ** 2) / (2 * s * s))
            heat[i, int(c)] = np.maximum(heat[i, int(c)], g)
            size[i, :, iy, ix] = [math.log(max(w, 1) / STRIDE), math.log(max(h, 1) / STRIDE)]
            off[i, :, iy, ix] = [cx - ix, cy - iy]
            mask[i, iy, ix] = 1
    return heat, size, off, mask


# ---------------------------------------------------------------------------- the network
def build_net():
    import torch.nn as nn

    def cbr(i, o, k=3, s=1, d=1):
        return nn.Sequential(nn.Conv2d(i, o, k, s, padding=d * (k // 2), dilation=d, bias=False),
                             nn.BatchNorm2d(o), nn.ReLU())

    class Net(nn.Module):
        def __init__(self):
            super().__init__()
            self.c1, self.c2, self.c3 = cbr(3, 16, s=2), cbr(16, 32, s=2), cbr(32, 32)
            self.c4, self.c5, self.c6 = cbr(32, 64, s=2), cbr(64, 64, d=2), cbr(64, 64, d=4)
            self.c7, self.c8 = cbr(96, 32, k=1), cbr(32, 32)
            self.heat, self.size, self.off = nn.Conv2d(32, N_CLS, 1), nn.Conv2d(32, 2, 1), nn.Conv2d(32, 2, 1)
            self.heat.bias.data.fill_(-2.2)

        def forward(self, x):
            import torch
            import torch.nn.functional as F
            a = self.c3(self.c2(self.c1(x)))
            b = self.c6(self.c5(self.c4(a)))
            f = self.c8(self.c7(torch.cat([F.interpolate(b, scale_factor=2, mode="nearest"), a], 1)))
            return self.heat(f), self.size(f), self.off(f), f

    return Net()


def to_input(imgs):
    import torch
    x = torch.from_numpy(imgs).permute(0, 3, 1, 2).float() / 255.0
    return (x - 0.45) / 0.25


def focal(pred, gt):
    import torch
    p = torch.sigmoid(pred).clamp(1e-4, 1 - 1e-4)
    pos = gt.eq(1).float()
    neg = 1 - pos
    pl = torch.log(p) * (1 - p) ** 2 * pos
    nl = torch.log(1 - p) * p ** 2 * (1 - gt) ** 4 * neg
    n = pos.sum().clamp(min=1)
    return -(pl.sum() + nl.sum()) / n


# ---------------------------------------------------------------------------- export to NumPy
def export(net, path, meta):
    import torch
    layers = {}
    for name in ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"]:
        seq = getattr(net, name)
        conv, bn = seq[0], seq[1]
        w = conv.weight.detach().numpy()
        g = (bn.weight / torch.sqrt(bn.running_var + bn.eps)).detach().numpy()
        layers[name + "_w"] = (w * g[:, None, None, None]).astype(np.float32)
        layers[name + "_b"] = (bn.bias.detach().numpy() - bn.running_mean.detach().numpy() * g).astype(np.float32)
        layers[name + "_cfg"] = np.array([conv.stride[0], conv.dilation[0]])
    for name in ["heat", "size", "off"]:
        conv = getattr(net, name)
        layers[name + "_w"] = conv.weight.detach().numpy().astype(np.float32)
        layers[name + "_b"] = conv.bias.detach().numpy().astype(np.float32)
    layers["classes"] = np.array(meta["classes"])
    np.savez_compressed(path, **layers)
    with open(os.path.splitext(path)[0] + ".json", "w") as f:
        json.dump(meta, f, indent=1)


# ---------------------------------------------------------------------------- scoring
def iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / max(u, 1e-9)


def score(dets_list, boxes_list, thr, clear_px=30, classes=None):
    """found share per class (clear toys), false alarms per picture, wrong names, 'find the X' task"""
    found = np.zeros(N_CLS)
    total = np.zeros(N_CLS)
    false, wrong, n = 0, 0, len(boxes_list)
    find_ok = np.zeros((N_CLS, 2))
    find_n = np.zeros((N_CLS, 2))
    for dets, boxes in zip(dets_list, boxes_list):
        dets = [d for d in dets if d[1] >= thr]
        used = set()
        for b in boxes:
            c = int(b[0])
            if b[5] < clear_px:
                continue
            total[c] += 1
            best, bi = 0, -1
            for j, d in enumerate(dets):
                o = iou(b[1:5], d[2:6])
                if d[0] == c and o > best:
                    best, bi = o, j
            if best >= 0.3:
                found[c] += 1
                used.add(bi)
        for j, d in enumerate(dets):
            if j in used:
                continue
            match = [b for b in boxes if iou(b[1:5], d[2:6]) >= 0.3]
            if not match:
                false += 1
            elif all(int(b[0]) != d[0] for b in match):
                wrong += 1
        for c in range(N_CLS):
            present = [b for b in boxes if int(b[0]) == c and b[5] >= clear_px]
            cand = [d for d in dets if d[0] == c]
            k = 1 if present else 0
            find_n[c, k] += 1
            if present:
                if cand:
                    top = max(cand, key=lambda d: d[1])
                    find_ok[c, 1] += any(iou(b[1:5], top[2:6]) >= 0.3 for b in boxes if int(b[0]) == c)
            else:
                ignore = any(int(b[0]) == c for b in boxes)     # only a sliver showing: no score
                if ignore:
                    find_n[c, 0] -= 1
                else:
                    find_ok[c, 0] += not cand
    names = classes or [str(i) for i in range(N_CLS)]
    return dict(found=round(float(found.sum() / max(total.sum(), 1)), 3),
                found_per_class={names[c]: round(float(found[c] / max(total[c], 1)), 2) for c in range(N_CLS)},
                false_per_picture=round(false / n, 3), wrong_name_per_picture=round(wrong / n, 3),
                find_when_there={names[c]: round(float(find_ok[c, 1] / max(find_n[c, 1], 1)), 2) for c in range(N_CLS)},
                no_false_find_when_absent=round(float(find_ok[:, 0].sum() / max(find_n[:, 0].sum(), 1)), 3))


def detect_torch(net, imgs, bs=256):
    import torch
    import torch.nn.functional as F
    from pipmini.vision.objects import decode
    net.eval()
    out = []
    with torch.no_grad():
        for i in range(0, len(imgs), bs):
            h, s, o, _ = net(to_input(imgs[i:i + bs]))
            h = torch.sigmoid(h).numpy()
            s, o = s.numpy(), o.numpy()
            for k in range(len(h)):
                out.append(decode(h[k], s[k], o[k], thr=0.05))
    net.train()
    return out


def tune_blobs(imgs, boxes_list, tries=80, seed=0):
    """model A has no network, but it has settings: try many, keep the best (trial and error)"""
    rng = np.random.default_rng(seed)
    best, best_s = None, -1e9
    for t in range(tries):
        cfg = dict(min_sat=int(rng.integers(70, 220)), min_val=int(rng.integers(30, 160)),
                   min_area=int(rng.integers(6, 40)), max_area_share=float(rng.uniform(0.02, 0.3)),
                   min_fill=float(rng.uniform(0, 0.6)))
        if t == 0:
            cfg = dict(min_sat=110, min_val=60, min_area=12, max_area_share=0.25, min_fill=0.0)
        r = blob_score(imgs, boxes_list, cfg=cfg)
        s = r["found_any_toy"] - 0.1 * r["false_per_picture"]
        if s > best_s:
            best, best_s = dict(cfg, result=r), s
    return best


def blob_score(imgs, boxes_list, clear_px=30, cfg=None):
    """model A: does a colour blob sit on each clear toy, and how many blobs are on no toy?"""
    from pipmini.vision.objects import ColourBlobs
    cb = ColourBlobs(**(cfg or {}))
    found = total = false = 0
    t0 = time.time()
    for img, boxes in zip(imgs, boxes_list):
        blobs = cb.find(img)
        used = set()
        for b in boxes:
            if b[5] < clear_px:
                continue
            total += 1
            hit = [j for j, bl in enumerate(blobs) if iou(b[1:5], bl["box"]) >= 0.3]
            if hit:
                found += 1
                used.update(hit)
        for j, bl in enumerate(blobs):
            if j not in used and not any(iou(b[1:5], bl["box"]) >= 0.3 for b in boxes):
                false += 1
    return dict(found_any_toy=round(found / max(total, 1), 3), false_per_picture=round(false / len(imgs), 3),
                ms_per_picture=round((time.time() - t0) / len(imgs) * 1000, 2))


# ---------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--train", type=int, default=24000)
    ap.add_argument("--test", type=int, default=2000)
    ap.add_argument("--epochs", type=int, default=14)
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--threads", type=int, default=2)
    ap.add_argument("--cache", default="/tmp/pip_objects")
    ap.add_argument("--out", default=os.path.join(C.MODELS, "objects.npz"))
    args = ap.parse_args()
    import torch
    import visionsim as V
    torch.set_num_threads(args.threads)
    torch.manual_seed(0)
    os.makedirs(args.cache, exist_ok=True)
    t0 = time.time()
    tr_x, tr_b = render_set(args.train, "train", 1, args.workers, os.path.join(args.cache, f"train{args.train}.npz"))
    te_x, te_b = render_set(args.test, "test", 2, args.workers, os.path.join(args.cache, f"test{args.test}.npz"))
    va_x, va_b = render_set(800, "train", 3, args.workers, os.path.join(args.cache, "val800.npz"))
    print(f"pictures: {len(tr_x)} train, {len(va_x)} check, {len(te_x)} test rooms ({time.time() - t0:.0f}s)", flush=True)
    first = dict(min_sat=110, min_val=60, min_area=12, max_area_share=0.25, min_fill=0.0)
    print("model A (colour blobs), first settings, test rooms:", blob_score(te_x, te_b, cfg=first), flush=True)
    tuned = tune_blobs(va_x[:400], va_b[:400])
    cfg = {k: v for k, v in tuned.items() if k != "result"}
    blob_test = blob_score(te_x, te_b, cfg=cfg)        # score first: opening the file for writing empties it
    with open(os.path.join(C.MODELS, "colour_blobs.json"), "w") as f:
        json.dump(dict(model="A: colour blobs (pi/pipmini/vision/objects.py)",
                       tuned_by="train/train_objects.py: 80 random settings tried on simulated rooms",
                       settings=cfg, test_rooms=blob_test), f, indent=1)
    print("model A tuned:", cfg, "test rooms:", blob_test, flush=True)

    net = build_net()
    opt = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=1e-4)
    steps = args.epochs * (len(tr_x) // 64)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=2e-3, total_steps=steps, pct_start=0.15)
    rng = np.random.default_rng(0)
    log = []
    best = -1
    for ep in range(args.epochs):
        perm = rng.permutation(len(tr_x))
        tl = 0.0
        for k in range(len(tr_x) // 64):
            idx = perm[k * 64:(k + 1) * 64]
            flip = rng.random(len(idx)) < 0.5
            x = tr_x[idx].copy()
            x[flip] = x[flip, :, ::-1]
            heat, size, off, mask = (torch.from_numpy(a) for a in targets([tr_b[i] for i in idx], flip))
            ph, ps, po, _ = net(to_input(x))
            m = mask.unsqueeze(1)
            loss = focal(ph, heat) + (0.1 * (ps - size).abs() * m).sum() / m.sum().clamp(min=1) + \
                ((po - off).abs() * m).sum() / m.sum().clamp(min=1)
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 5.0)
            opt.step()
            sched.step()
            tl += float(loss)
        vd = detect_torch(net, va_x)
        # the level for "I see it": the one that gets most right on the check pictures
        best_thr, best_f = 0.3, -1
        for thr in np.arange(0.15, 0.8, 0.05):
            s = score(vd, va_b, thr)
            f = s["found"] - 0.5 * s["false_per_picture"] - 0.5 * s["wrong_name_per_picture"]
            if f > best_f:
                best_thr, best_f = float(thr), f
        td = detect_torch(net, te_x)
        st = score(td, te_b, best_thr, classes=V.CLASSES)
        log.append(dict(epoch=ep, loss=round(tl / (len(tr_x) // 64), 4), threshold=round(best_thr, 2),
                        test=dict(found=st["found"], false=st["false_per_picture"], wrong=st["wrong_name_per_picture"])))
        print(f"epoch {ep:2d} loss {tl / (len(tr_x) // 64):.3f}  level {best_thr:.2f}  test rooms: found {st['found']:.3f} "
              f"false/picture {st['false_per_picture']:.3f} wrong names/picture {st['wrong_name_per_picture']:.3f} "
              f"({time.time() - t0:.0f}s)", flush=True)
        if best_f > best:
            best = best_f
            meta = dict(model="B: CenterNet-style toy finder (pi/pipmini/vision/objects.py)",
                        trained_by="train/train_objects.py on simulated rooms (train/visionsim.py)",
                        classes=V.CLASSES, input=[160, 120], stride=STRIDE, threshold=round(best_thr, 2),
                        pictures=dict(train=len(tr_x), test=len(te_x)), test=st, log=log)
            export(net, args.out, meta)
    # final: the exported (best) network run through the NumPy code the Pi uses
    from pipmini.vision.objects import ItemFinder
    finder = ItemFinder(args.out)
    t1 = time.time()
    nd = [finder.detect(img, thr=0.05) for img in te_x[:300]]
    ms = (time.time() - t1) / 300 * 1000
    td_np = [[(d["cls"], d["score"], *d["box"]) for d in dets] for dets in nd]
    meta = json.load(open(os.path.splitext(args.out)[0] + ".json"))
    st = score(td_np, te_b[:300], meta["threshold"], classes=V.CLASSES)
    meta["numpy_check"] = dict(pictures=300, ms_per_picture=round(ms, 1), **st)
    meta["model_A_colour_blobs"] = blob_score(te_x, te_b, cfg=cfg)
    with open(os.path.splitext(args.out)[0] + ".json", "w") as f:
        json.dump(meta, f, indent=1)
    print("NumPy version on 300 test pictures:", json.dumps(meta["numpy_check"], indent=1))
    print("saved", args.out)


if __name__ == "__main__":
    main()
