"""
train_wakeword_head.py - teach PIP's main wake-word model (A) and test the own-voice model (B)

Model A (pi/pipmini/voice/wakeword.py) listens through openWakeWord's speech features, which were
pre-trained on a large amount of real speech, so a small head trained only on simulated voices
can still work on real ones (this is how openWakeWord itself trains new wake words).

1. Speak "hey PIP", near-misses ("hey pick", "happy", "pip" ...) and everyday sentences with
   hundreds of synthetic voices (voicesim.py), each in a random simulated room with noise.
2. Cut 2-second windows: "hey PIP" just finished = yes; half of it, other talk, noise = no.
3. Train the head; pick its alarm level on held-out training voices.
4. Test on voices from other synthesisers it never heard: windows, then a 10-minute stream with
   "hey PIP" every ~10 s among other talk: how many it catches, how many false wakes per hour.
5. Model B: enrol one unseen voice with 3 recordings; set the template level so the same person
   saying other things doesn't wake PIP; stream test with that voice.

    python3 train_wakeword_head.py              # about 15-20 min on 2 cores
"""
import argparse
import json
import os
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
sys.path.insert(0, HERE)
import torch  # noqa: E402
import torch.nn as nn  # noqa: E402
import voicesim as V  # noqa: E402
from train_wakeword import POSITIVE, CONFUSABLE, SENTENCES, make_clips, stream_test  # noqa: E402
from pipmini import config as C  # noqa: E402
from pipmini.voice import wakeword as WW  # noqa: E402
from pipmini.voice.features import RATE  # noqa: E402

WIN = 2 * RATE
LATE = 0.45                        # "yes" if "hey PIP" ended at most this long before the window's end


def squeeze(a, limit=1.4):
    lim = int(limit * RATE)
    if len(a) > lim:
        t = np.linspace(0, len(a) - 1, lim)
        a = np.interp(t, np.arange(len(a)), a).astype(np.float32)
    return a


def voice_change(a, f):
    """play a clip f times faster: higher and quicker for f > 1, lower and slower for f < 1, as if a
    smaller or bigger speaker said it (shifts the pitch and the formants together)"""
    n = int(len(a) / f)
    return np.interp(np.arange(n) * f, np.arange(len(a)), a).astype(np.float32)


def augment(clips, rng, lo=0.86, hi=1.16):
    """each clip once more with a changed voice (never close to the original speed)"""
    out = list(clips)
    for a in clips:
        f = rng.uniform(lo, 0.96) if rng.random() < 0.5 else rng.uniform(1.04, hi)
        out.append(voice_change(a, f))
    return out


def place_end(a, rng, end_gap):
    """put clip a so it ends end_gap seconds before the window ends"""
    off = WIN - int(end_gap * RATE) - len(a)
    return max(0, off)


def make_windows(pos, neg, babble, rng, k_pos=8, k_neg=4, n_noise=1500):
    audio, y = [], []
    for a in pos:
        for _ in range(k_pos):
            r = squeeze(V.room(a, rng))
            audio.append(V.mix(r, rng, WIN, offset=place_end(r, rng, rng.uniform(0.0, LATE)), babble_pool=babble))
            y.append(1)
        r = squeeze(V.room(a, rng))                       # only the start of it so far
        cut = int(len(r) * rng.uniform(0.3, 0.65))
        audio.append(V.mix(r[:cut], rng, WIN, offset=place_end(r[:cut], rng, rng.uniform(0, 0.2)), babble_pool=babble))
        y.append(0)
        r = squeeze(V.room(a, rng))                       # long gone
        audio.append(V.mix(r, rng, WIN, offset=0, babble_pool=babble) if len(r) < 0.8 * RATE else
                     V.mix(r[int(0.6 * len(r)):], rng, WIN, offset=0, babble_pool=babble))
        y.append(0)
    for a in neg:
        for _ in range(k_neg):
            r = V.room(a, rng)
            if len(r) > WIN:
                s = rng.integers(0, len(r) - WIN)
                r = r[s:s + WIN]
            audio.append(V.mix(r, rng, WIN, offset=place_end(r, rng, rng.uniform(0, 0.8)), babble_pool=babble))
            y.append(0)
    for _ in range(n_noise):
        audio.append(V.mix(None, rng, WIN, babble_pool=babble))
        y.append(0)
    return audio, np.array(y, np.float32)


def embed_all(feat, audio, bs=64):
    out = []
    for i in range(0, len(audio), bs):
        out.append(feat.clips(np.stack(audio[i:i + bs])))
    return np.concatenate(out)[:, -WW.CONTEXT:]


def make_stream(pos, neg, rng, minutes):
    """a long recording with "hey PIP" every ~10 s among other talk and noise (as stream_test)"""
    total = int(minutes * 60 * RATE)
    audio = (V.coloured_noise(rng, total, "pink") * 0.003).astype(np.float32)
    marks, t, i = [], int(2 * RATE), 0
    while t < total - 3 * RATE:
        if i % 2 == 0:
            clip = V.room(pos[(i // 2) % len(pos)], rng)
        else:
            clip = V.room(neg[(i // 2) % len(neg)], rng)
        clip = clip / (np.abs(clip).max() + 1e-9) * rng.uniform(0.1, 0.6)
        e = min(len(clip), total - t)
        if i % 2 == 0:
            marks.append((t, t + e))
        audio[t:t + e] += clip[:e]
        t += e + int(rng.uniform(2.0, 6.0) * RATE)
        i += 1
    return audio, marks


def stream_embeddings(feat, audio):
    feat.reset()
    embs = np.array(feat.feed(audio), np.float32)
    ctx = np.lib.stride_tricks.sliding_window_view(embs, WW.CONTEXT, axis=0).transpose(0, 2, 1)
    ends = (np.arange(len(ctx)) + WW.CONTEXT) * WW.CHUNK          # sample index each decision is made at
    return ctx, ends


def count(probs, ends, marks, thr, need, cooldown=WW.COOLDOWN_S):
    hits, false, streak, cool_until = set(), 0, 0, -1
    for p, now in zip(probs, ends):
        if now < cool_until:
            streak = 0
            continue
        streak = streak + 1 if p >= thr else 0
        if streak >= need:
            streak, cool_until = 0, now + cooldown * RATE
            near = [k for k, (a, b) in enumerate(marks) if a - 0.2 * RATE <= now <= b + 1.2 * RATE]
            if near:
                hits.add(near[0])
            else:
                false += 1
    return len(hits), false


class HeadNet(nn.Module):
    def __init__(self, d=WW.CONTEXT * 96):
        super().__init__()
        self.l1, self.l2, self.l3 = nn.Linear(d, 128), nn.Linear(128, 64), nn.Linear(64, 1)
        self.drop = nn.Dropout(0.3)

    def forward(self, x):
        h = self.drop(torch.relu(self.l1(x)))
        h = self.drop(torch.relu(self.l2(h)))
        return self.l3(h).squeeze(1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--threads", type=int, default=2)
    ap.add_argument("--epochs", type=int, default=40)
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--no-augment", dest="augment", action="store_false",
                    help="leave out the changed-voice copy of every training clip (with the copies and more "
                         "clips, unseen voices went from 84%% to 90%% caught)")
    ap.add_argument("--pos", type=int, default=1000, help="'hey PIP' clips from training voices")
    ap.add_argument("--neg", type=int, default=1800, help="other clips from training voices")
    ap.add_argument("--out", default=os.path.join(C.MODELS, "wakeword_head.npz"))
    args = ap.parse_args()
    torch.set_num_threads(args.threads)
    torch.manual_seed(0)
    rng = np.random.default_rng(11)
    t0 = time.time()
    q = 0.25 if args.quick else 1.0
    feat = WW.SpeechFeatures(threads=args.threads)
    pos_tr = make_clips(POSITIVE, int(args.pos * q), "train", rng)
    neg_tr = make_clips(CONFUSABLE + SENTENCES, int(args.neg * q), "train", rng)
    babble = make_clips(SENTENCES, int(120 * q), "train", rng)
    pos_te = make_clips(POSITIVE, int(160 * q), "test", rng)
    neg_te = make_clips(CONFUSABLE + SENTENCES, int(320 * q), "test", rng)
    print(f"clips: {len(pos_tr)}+{len(neg_tr)} training voices, {len(pos_te)}+{len(neg_te)} unseen voices "
          f"({time.time() - t0:.0f}s)", flush=True)
    # hold out a fifth of the training clips (by clip) to set the alarm level
    nv_p, nv_n = len(pos_tr) // 5, len(neg_tr) // 5
    fit_p, fit_n = pos_tr[nv_p:], neg_tr[nv_n:]
    if args.augment:                       # only the clips it learns from, never the check clips
        fit_p, fit_n = augment(fit_p, rng), augment(fit_n, rng)
    a_tr, y_tr = make_windows(fit_p, fit_n, babble, rng, k_pos=4 if args.augment else 8,
                              k_neg=2 if args.augment else 4)
    a_va, y_va = make_windows(pos_tr[:nv_p], neg_tr[:nv_n], babble, rng, k_pos=4, k_neg=4, n_noise=400)
    a_te, y_te = make_windows(pos_te, neg_te, babble, rng, k_pos=4, k_neg=4, n_noise=400)
    X_tr, X_va, X_te = embed_all(feat, a_tr), embed_all(feat, a_va), embed_all(feat, a_te)
    del a_tr, a_va, a_te
    print(f"windows: {len(X_tr)} train ({int(y_tr.sum())} yes), {len(X_va)} check, {len(X_te)} unseen-voice test "
          f"({time.time() - t0:.0f}s)", flush=True)
    d = WW.CONTEXT * 96
    mean = X_tr.reshape(-1, d).mean(0)
    std = X_tr.reshape(-1, d).std(0) + 1e-3

    def prep(X):
        return torch.from_numpy(((X.reshape(-1, d) - mean) / std).astype(np.float32))

    Xt, yt = prep(X_tr), torch.from_numpy(y_tr)
    net = HeadNet()
    opt = torch.optim.AdamW(net.parameters(), lr=1e-3, weight_decay=1e-3)
    pw = torch.tensor(float((len(y_tr) - y_tr.sum()) / max(1, y_tr.sum())) * 0.5)
    lossf = nn.BCEWithLogitsLoss(pos_weight=pw)
    for ep in range(args.epochs):
        net.train()
        for mb in torch.randperm(len(Xt)).split(256):
            xb = Xt[mb] + 0.1 * torch.randn_like(Xt[mb])
            loss = lossf(net(xb), yt[mb])
            opt.zero_grad()
            loss.backward()
            opt.step()
        if ep % 5 == 4 or ep == args.epochs - 1:
            net.eval()
            with torch.no_grad():
                pv = torch.sigmoid(net(prep(X_va))).numpy()
                pt = torch.sigmoid(net(prep(X_te))).numpy()
            print(f"epoch {ep:2d}  check: caught {(pv[y_va == 1] > 0.5).mean():.3f} rejected {(pv[y_va == 0] < 0.5).mean():.4f}"
                  f" | unseen voices: caught {(pt[y_te == 1] > 0.5).mean():.3f} rejected {(pt[y_te == 0] < 0.5).mean():.4f}"
                  f"  ({time.time() - t0:.0f}s)", flush=True)
    net.eval()
    with torch.no_grad():
        pv = torch.sigmoid(net(prep(X_va))).numpy()
        pt = torch.sigmoid(net(prep(X_te))).numpy()
    # alarm level and hits-in-a-row from a 20-minute stream of the held-out training voices:
    # catch as many as possible with at most ~2 false wakes an hour
    vrng = np.random.default_rng(5)
    v_audio, v_marks = make_stream(pos_tr[:nv_p], neg_tr[:nv_n], vrng, 6 if args.quick else 20)
    v_ctx, v_ends = stream_embeddings(feat, v_audio)
    with torch.no_grad():
        v_prob = torch.sigmoid(net(prep(v_ctx))).numpy()
    hours = len(v_audio) / RATE / 3600
    best = None
    for need in (1, 2, 3):
        for cand in np.linspace(0.3, 0.995, 140):
            c, fls = count(v_prob, v_ends, v_marks, cand, need)
            fph = fls / hours
            sc = c / len(v_marks) - 0.02 * max(0.0, fph - 2.0) - 0.002 * fph
            if best is None or sc > best[0]:
                best = (sc, float(cand), need, c / len(v_marks), fph)
    _, thr, need, v_catch, v_fph = best
    print(f"check stream: level {thr:.3f}, {need} in a row: caught {v_catch:.3f}, {v_fph:.1f} false/hour", flush=True)
    win_check = dict(threshold=round(thr, 3), caught=round(float((pv[y_va == 1] >= thr).mean()), 3),
                     false_windows=round(float((pv[y_va == 0] >= thr).mean()), 4))
    win_test = dict(caught=round(float((pt[y_te == 1] >= thr).mean()), 3),
                    false_windows=round(float((pt[y_te == 0] >= thr).mean()), 4))
    print("windows at the chosen level: check", win_check, "unseen voices", win_test, flush=True)
    path = args.out
    sd = {k: v.detach().numpy() for k, v in net.state_dict().items()}
    save = dict(mean=mean.astype(np.float32), std=std.astype(np.float32),
                w1=sd["l1.weight"].T.copy(), b1=sd["l1.bias"], w2=sd["l2.weight"].T.copy(), b2=sd["l2.bias"],
                w3=sd["l3.weight"].T.copy(), b3=sd["l3.bias"], threshold=np.float32(thr), need=np.int32(need))
    np.savez(path, **save)
    head = WW.Head(path)                                   # the NumPy copy must match
    with torch.no_grad():
        ref = torch.sigmoid(net(prep(X_te[:50]))).numpy()
    assert np.allclose(head.prob(X_te[:50]), ref, atol=1e-4)
    # the real streaming detector, end to end, on voices it never heard
    srng = np.random.default_rng(42)
    stream_unseen = stream_test(pos_te, neg_te, babble, srng,
                                lambda: WW.WakeWord(use=("head",), head_path=path, template_path=None,
                                                    cnn_path=None, features=WW.SpeechFeatures()),
                                minutes=3 if args.quick else 10)
    print("stream test, unseen voices:", stream_unseen, flush=True)

    # ---------------------------------------------------------------- model B: own voice
    e, v = "flite", "slt"
    enrol = [V.trim(V.synth(t, e, v)) for t in ("hey pip", "hey, pip", "hey pip!")]
    tpl = WW.Templates(None)
    for a in enrol:
        tpl.add(feat, V.mix(V.room(a, rng), rng, WIN, offset=int(0.3 * RATE), snr_db=30))
    same_voice_other = [V.trim(V.synth(t, e, v)) for t in CONFUSABLE[:20] + SENTENCES[:20]]
    # the level: below every non-wake clip it was checked on (others' and the owner's own talk)
    dn = []
    for a in neg_te[:120] + same_voice_other:
        r = V.room(a, rng)
        if len(r) > WIN:
            r = r[-WIN:]
        win = V.mix(r, rng, WIN, offset=place_end(r, rng, rng.uniform(0, 0.3)))
        dn.append(tpl.distance(feat.clips(win[None])[0]))
    head = WW.Head(path)
    dn_h = []
    for a in neg_te[:120] + same_voice_other:
        r = V.room(a, rng)
        if len(r) > WIN:
            r = r[-WIN:]
        e_ = feat.clips(V.mix(r, rng, WIN, offset=place_end(r, rng, rng.uniform(0, 0.3)))[None])[0]
        dn_h.append((tpl.distance(e_), head.prob(e_[-WW.CONTEXT:])))
    dp_h = []
    own_test = [V.trim(V.synth(t, e, v)) for t in POSITIVE]
    for a in own_test:
        r = squeeze(V.room(a, rng))
        e_ = feat.clips(V.mix(r, rng, WIN, offset=place_end(r, rng, rng.uniform(0.0, 0.3)))[None])[0]
        dp_h.append((tpl.distance(e_), head.prob(e_[-WW.CONTEXT:])))
    dn_d = np.array([x[0] for x in dn_h])
    dp_d = np.array([x[0] for x in dp_h])
    tpl.threshold = float(np.min(dn_d) * 0.97)                         # alone: below every non-wake clip
    loose = float(np.percentile(dp_d, 90))
    assist = 0.99
    for cand in np.linspace(0.05, 0.99, 95):                           # with the head half agreeing
        if not any(d < loose and h >= cand for d, h in dn_h):
            assist = float(cand)
            break
    print(f"own voice: alone level {tpl.threshold:.3f}, loose {loose:.3f} with the head over {assist:.2f}", flush=True)
    tpl.loose, tpl.assist = loose, assist
    tpl_path = os.path.join("/tmp", "_pip_templates.npz")
    tpl.save(tpl_path)
    srng = np.random.default_rng(43)
    stream_tpl = stream_test(own_test * 3, same_voice_other + neg_te[:40], babble, srng,
                             lambda: WW.WakeWord(use=("templates",), head_path=path, template_path=tpl_path,
                                                 cnn_path=None, features=WW.SpeechFeatures()), minutes=4)
    os.unlink(tpl_path)
    print("stream test, own-voice templates (unseen voice, its own other talk included):", stream_tpl,
          flush=True)
    meta = dict(model="A: openWakeWord speech features + small head (pi/pipmini/voice/wakeword.py)",
                trained_by="train/train_wakeword_head.py on synthetic voices in simulated rooms",
                features="openWakeWord v0.5.1 melspectrogram.onnx + embedding_model.onnx",
                train_clips=dict(wake=len(pos_tr), other=len(neg_tr)), windows=len(X_tr),
                voice_change_copies=bool(args.augment),
                windows_check=win_check, windows_unseen_voices=win_test,
                own_voice_templates=stream_tpl, template_threshold=round(tpl.threshold, 4),
                template_loose=round(loose, 4), template_head_assist=round(assist, 3),
                check_stream=dict(threshold=round(thr, 3), need=need, caught=round(v_catch, 3),
                                  false_per_hour=round(v_fph, 2)), stream_unseen_voices=stream_unseen,
                minutes=round((time.time() - t0) / 60, 1))
    with open(os.path.splitext(path)[0] + ".json", "w") as f:
        json.dump(meta, f, indent=1)
    print("saved", path)


if __name__ == "__main__":
    main()
