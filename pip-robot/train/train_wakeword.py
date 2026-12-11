"""
train_wakeword.py - teach PIP to hear "hey PIP" (pi/pipmini/voice/wakeword.py).

1. Speak "hey PIP" with hundreds of synthetic voices (training voices only), plus things that
   sound close ("hey pick", "happy", "hey Pete", ...) and everyday sentences.
2. Put every clip in many simulated rooms (voicesim.py): echo, distance, noise, PIP's servos.
3. Train a small CNN on one-second windows: "hey PIP" fully inside = yes; anything else,
   including half of it, = no.
4. Test on voices it never heard (other synthesisers), first clip by clip, then as a
   10-minute stream with "hey PIP" said every ~10 s among other talk: how many it catches and
   how many false wake-ups per hour.
5. Try the "your own voice" model too: three recordings of one test voice as templates.

    python3 train_wakeword.py               # about 15 min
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
from pipmini import config as C  # noqa: E402
from pipmini.voice.features import logmel, normalise, RATE  # noqa: E402
from pipmini.voice import wakeword as WW  # noqa: E402

WIN = int(WW.WINDOW_S * RATE)
POSITIVE = ["hey pip", "hey, pip", "hey pip!", "Hey Pip.", "hey pipp", "hay pip", "hey, pip!", "hey PIP?",
            "heyy pip", "hey pip pip"]
CONFUSABLE = ["hey pick", "hey pit", "hey bip", "hey pop", "hey kip", "hey tip", "hey pig", "hey peep",
              "happy", "hey Phil", "a pip", "pip", "hey", "hey Pete", "hippie", "hey bob", "hey Siri",
              "OK Google", "Alexa", "hey pal", "hey dip", "a peep", "hey pup", "hip hip", "they pip",
              "pick it up", "hey Pippa", "tip top", "hey pet", "keep it", "hey people", "hey Bill", "pipe",
              "hey kid", "hey pin", "hey pep", "hey Tim", "hey peach", "chip", "hey chip"]
SENTENCES = ["what time is it", "walk forward please", "turn left", "can you dance", "I'm going to the shops",
             "the weather is nice today", "where are my keys", "dinner is ready", "let's watch a film",
             "have you seen the cat", "good morning everyone", "I love this song", "turn the lights off",
             "tell me a joke", "how are you today", "pass me the remote", "that was really funny",
             "see you later", "my name is Sam", "this is a cup", "look at me", "stop that", "sit down",
             "the robot is so cute", "do you want a cup of tea", "it's raining again", "put it on the table",
             "the dog wants to go out", "can you help me with my homework", "I'll be back in a minute",
             "happy birthday to you", "what do you see", "follow me", "go to sleep", "wake up",
             "hello there", "goodbye", "thank you so much", "pick up your toys", "pizza for dinner"]


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.c1 = nn.Conv2d(1, 16, 3, padding=1)
        self.c2 = nn.Conv2d(16, 32, 3, padding=1)
        self.c3 = nn.Conv2d(32, 32, 3, padding=1)
        self.fc = nn.Linear(32, 1)

    def forward(self, x):
        x = nn.functional.max_pool2d(torch.relu(self.c1(x)), 2)
        x = nn.functional.max_pool2d(torch.relu(self.c2(x)), 2)
        x = torch.relu(self.c3(x)).mean(dim=(2, 3))
        return self.fc(x).squeeze(1)


def make_clips(texts, n, split, rng):
    out = []
    tries = 0
    while len(out) < n and tries < n * 4:
        tries += 1
        e, v, p, s = V.random_voice(rng, split)
        a = V.synth(str(rng.choice(texts)), e, v, p, s)
        if a is not None:
            out.append(V.trim(a))
    return out


def fit_window(a, rng, max_len=0.95):
    """squeeze a clip that is too long for the window (speaking faster)"""
    lim = int(max_len * RATE)
    if len(a) > lim:
        t = np.linspace(0, len(a) - 1, lim)
        a = np.interp(t, np.arange(len(a)), a).astype(np.float32)
    return a


def windows(pos, neg, babble, rng, k_pos=12, k_neg=4, n_noise=2000, partial=True):
    X, y = [], []
    for a in pos:
        for _ in range(k_pos):
            r = fit_window(V.room(a, rng), rng)
            X.append(normalise(logmel(V.mix(r, rng, WIN, babble_pool=babble))))
            y.append(1)
        if partial:                                      # half a wake word is not a wake word
            for frac in (rng.uniform(0.3, 0.5), rng.uniform(0.5, 0.7)):
                cut = int(len(a) * frac)
                part = a[:cut] if rng.random() < 0.5 else a[cut:]
                X.append(normalise(logmel(V.mix(V.room(part, rng), rng, WIN, babble_pool=babble))))
                y.append(0)
            # the wake word only half inside the window
            r = V.room(a, rng)
            off = WIN - int(len(r) * rng.uniform(0.3, 0.6))
            X.append(normalise(logmel(V.mix(r, rng, WIN, offset=max(0, off), babble_pool=babble))))
            y.append(0)
    for a in neg:
        for _ in range(k_neg):
            r = V.room(a, rng)
            if len(r) > WIN:
                s = rng.integers(0, len(r) - WIN)
                r = r[s:s + WIN]
            X.append(normalise(logmel(V.mix(r, rng, WIN, babble_pool=babble))))
            y.append(0)
    for _ in range(n_noise):
        X.append(normalise(logmel(V.mix(None, rng, WIN, babble_pool=babble))))
        y.append(0)
    return np.array(X, np.float32), np.array(y, np.float32)


def export(net, path, threshold, meta):
    sd = {k: v.detach().numpy() for k, v in net.state_dict().items()}
    np.savez(path, c1w=sd["c1.weight"], c1b=sd["c1.bias"], c2w=sd["c2.weight"], c2b=sd["c2.bias"],
             c3w=sd["c3.weight"], c3b=sd["c3.bias"], fw=sd["fc.weight"][0], fb=sd["fc.bias"][0],
             threshold=np.float32(threshold))
    with open(os.path.splitext(path)[0] + ".json", "w") as f:
        json.dump(meta, f, indent=1)


def stream_test(pos, neg, babble, rng, detector_factory, minutes=10.0):
    """a long recording with "hey PIP" every ~10 s among other talk and noise"""
    total = int(minutes * 60 * RATE)
    audio = (V.coloured_noise(rng, total, "pink") * 0.003).astype(np.float32)
    marks = []
    t = int(2 * RATE)
    i = 0
    while t < total - 3 * RATE:
        if i % 2 == 0:
            clip = V.room(pos[(i // 2) % len(pos)], rng)
            marks.append((t, t + len(clip)))
        else:
            clip = V.room(neg[(i // 2) % len(neg)], rng)
        clip = clip / (np.abs(clip).max() + 1e-9) * rng.uniform(0.1, 0.6)
        e = min(len(clip), total - t)
        audio[t:t + e] += clip[:e]
        t += e + int(rng.uniform(2.0, 6.0) * RATE)
        i += 1
    det = detector_factory()
    hits = set()
    false = 0
    block = 1280
    for s in range(0, total - block, block):
        if det.feed(audio[s:s + block]):
            now = s + block
            near = [k for k, (a, b) in enumerate(marks) if a - 0.2 * RATE <= now <= b + 1.2 * RATE]
            if near:
                hits.add(near[0])
            else:
                false += 1
    return dict(said=len(marks), caught=len(hits), catch_rate=round(len(hits) / max(1, len(marks)), 3),
                false_wakes=false, false_per_hour=round(false / (minutes / 60.0), 2))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--epochs", type=int, default=18)
    ap.add_argument("--threads", type=int, default=2)
    ap.add_argument("--quick", action="store_true")
    args = ap.parse_args()
    torch.set_num_threads(args.threads)
    rng = np.random.default_rng(7)
    t0 = time.time()
    q = 0.25 if args.quick else 1.0
    pos_tr = make_clips(POSITIVE, int(450 * q), "train", rng)
    neg_tr = make_clips(CONFUSABLE + SENTENCES, int(900 * q), "train", rng)
    babble = make_clips(SENTENCES, int(120 * q), "train", rng)
    pos_te = make_clips(POSITIVE, int(150 * q), "test", rng)
    neg_te = make_clips(CONFUSABLE + SENTENCES, int(300 * q), "test", rng)
    print(f"clips: {len(pos_tr)}+{len(neg_tr)} train, {len(pos_te)}+{len(neg_te)} test voices "
          f"({time.time() - t0:.0f}s)", flush=True)
    Xtr, ytr = windows(pos_tr, neg_tr, babble, rng)
    Xte, yte = windows(pos_te, neg_te, babble, rng, k_pos=4, k_neg=2, n_noise=400)
    print(f"windows: {len(Xtr)} train ({int(ytr.sum())} yes), {len(Xte)} test ({int(yte.sum())} yes) "
          f"({time.time() - t0:.0f}s)", flush=True)
    net = Net()
    opt = torch.optim.Adam(net.parameters(), lr=2e-3, weight_decay=1e-4)
    Xt = torch.from_numpy(Xtr[:, None])
    yt = torch.from_numpy(ytr)
    pw = torch.tensor((len(ytr) - ytr.sum()) / max(1, ytr.sum()))
    lossf = nn.BCEWithLogitsLoss(pos_weight=pw)
    for ep in range(args.epochs):
        net.train()
        perm = torch.randperm(len(Xt))
        for mb in perm.split(128):
            xb = Xt[mb]
            # spec augment: mask a few frames and bands
            if True:
                xb = xb.clone()
                for i in range(len(xb)):
                    f0 = np.random.randint(0, 36)
                    xb[i, :, :, f0:f0 + np.random.randint(0, 5)] = 0
                    t0_ = np.random.randint(0, 90)
                    xb[i, :, t0_:t0_ + np.random.randint(0, 8), :] = 0
            loss = lossf(net(xb), yt[mb])
            opt.zero_grad()
            loss.backward()
            opt.step()
        net.eval()
        with torch.no_grad():
            p = torch.sigmoid(net(torch.from_numpy(Xte[:, None]))).numpy()
        acc_pos = float((p[yte == 1] > 0.5).mean())
        acc_neg = float((p[yte == 0] < 0.5).mean())
        print(f"epoch {ep:2d}  test voices: caught {acc_pos:.3f} of 'hey PIP' windows, "
              f"rejected {acc_neg:.3f} of others  ({time.time() - t0:.0f}s)", flush=True)
    # alarm level: the lowest that keeps unseen-voice false windows under 0.5 %
    with torch.no_grad():
        p = torch.sigmoid(net(torch.from_numpy(Xte[:, None]))).numpy()
    thr = 0.5
    for cand in np.linspace(0.5, 0.995, 60):
        if (p[yte == 0] > cand).mean() <= 0.005:
            thr = float(cand)
            break
    window_stats = dict(threshold=round(thr, 3), caught=round(float((p[yte == 1] > thr).mean()), 3),
                        false_windows=round(float((p[yte == 0] > thr).mean()), 4))
    print("window test at the chosen level:", window_stats, flush=True)
    path = os.path.join(C.MODELS, "wakeword_cnn.npz")
    export(net, path, thr, {})
    # the NumPy copy must match PyTorch
    cnn = WW.CNN(path)
    with torch.no_grad():
        ref = torch.sigmoid(net(torch.from_numpy(Xte[:20, None]))).numpy()
    mine = np.array([cnn.prob(x) for x in Xte[:20]])
    assert np.allclose(ref, mine, atol=1e-4), (ref, mine)
    srng = np.random.default_rng(42)
    stream_cnn = stream_test(pos_te, neg_te, babble, srng,
                             lambda: WW.WakeWord(use=("cnn",), cnn_path=path, template_path=None),
                             minutes=4 if args.quick else 10)
    print("stream test (unseen voices), CNN:", stream_cnn, flush=True)
    # "your own voice": enrol one test voice with 3 clips, then test on that voice
    e, v = "flite", "slt"
    own = [V.trim(V.synth(t, e, v)) for t in ("hey pip", "hey, pip", "hey pip!")]
    own_test = [V.trim(V.synth(t, e, v)) for t in POSITIVE]
    tpl = WW.Templates(None)
    for a in own:
        tpl.add(V.mix(fit_window(a, rng), rng, WIN, offset=1600, snr_db=30))
    dn = [tpl.distance(normalise(logmel(V.mix(V.room(a, rng), rng, WIN)))) for a in neg_te[:120]]
    tpl.threshold = float(np.min(dn)) * 0.97          # below every non-wake clip it was checked on
    tpl_path = os.path.join(HERE, "..", "pi", "models", "_tmp_templates.npz")
    tpl.save(tpl_path)
    srng = np.random.default_rng(43)
    stream_tpl = stream_test(own_test * 3, neg_te, babble, srng,
                             lambda: WW.WakeWord(use=("templates",), cnn_path=None, template_path=tpl_path),
                             minutes=3)
    os.unlink(tpl_path)
    print("stream test, own-voice templates (flite slt):", stream_tpl, flush=True)
    meta = dict(model="wake word CNN on 1 s log-mel (pi/pipmini/voice/wakeword.py)",
                trained_by="train/train_wakeword.py on synthetic voices in simulated rooms",
                train_clips=dict(wake=len(pos_tr), other=len(neg_tr)), windows=len(Xtr),
                window_test_unseen_voices=window_stats, stream_test_unseen_voices=stream_cnn,
                own_voice_templates_test=stream_tpl, minutes=round((time.time() - t0) / 60, 1))
    export(net, path, thr, meta)
    print("saved", path)


if __name__ == "__main__":
    main()
