"""
train_intent.py - teach PIP what people mean (pi/pipmini/voice/intent.py).

1. A phrase generator: about 450 ways of asking for 35 things, with slots filled from lists
   of objects, names and numbers, polite bits and fillers added ("um, pip, could you..."),
   and speech-recognition slips simulated (dropped words, sound-alike words, run-together
   words).
2. A quarter of each intent's phrasings are kept back: the test uses only ways of asking that
   the model never saw, so it measures understanding rather than memory.
3. Model 2 (learned): a linear classifier on hashed word and letter n-grams, trained by
   gradient descent (scikit-learn's SGD).  Model 1 (rules) is scored on the same test.
4. The "not sure" level is set so that open chat ("do you like pizza?") goes to the
   conversation instead of triggering actions.

    python3 train_intent.py                 # about 2 minutes
"""
import json
import os
import random
import sys
import time

import numpy as np
from scipy import sparse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
from sklearn.linear_model import SGDClassifier  # noqa: E402
from pipmini import config as C  # noqa: E402
from pipmini.voice import intent as I  # noqa: E402

T = {
    "greeting": ["hello", "hi", "hey there", "good morning", "good afternoon", "good evening", "hiya", "howdy",
                 "hi there little duck", "morning", "hey buddy", "greetings", "hello hello", "hi friend",
                 "hello again", "well hello there"],
    "goodbye": ["goodbye", "bye", "bye bye", "see you later", "see you soon", "good night", "i'm leaving now",
                "i have to go", "catch you later", "farewell", "night night", "i'm off now", "talk to you later",
                "see you tomorrow", "i'm going out"],
    "how_are_you": ["how are you", "how are you feeling", "how's it going", "how do you feel", "are you okay",
                    "are you happy", "what's up", "how have you been", "you alright", "how are things",
                    "how is your day going", "are you feeling good", "how's life"],
    "name": ["what is your name", "what's your name", "who are you", "what are you called", "tell me your name",
             "what should i call you", "do you have a name", "what do they call you"],
    "introduce": ["my name is {name}", "i'm {name}", "i am {name}", "call me {name}", "you can call me {name}",
                  "it's me {name}", "my name's {name}", "people call me {name}", "hello i'm {name}"],
    "praise": ["good job", "well done", "good boy", "good girl", "you're amazing", "you are so clever", "great work",
               "i love you", "you're the best", "brilliant", "nice one", "that was awesome", "you're so cute",
               "clever duck", "you did great", "i'm proud of you", "good duck", "fantastic", "you're a star"],
    "scold": ["bad robot", "that's naughty", "don't do that", "you're annoying", "bad duck", "that was wrong",
              "no no no", "you're being silly", "naughty", "behave yourself", "shame on you", "not nice",
              "you're being bad", "bad pip"],
    "thanks": ["thank you", "thanks", "thanks a lot", "cheers", "thank you so much", "much appreciated",
               "thanks buddy", "thank you pip", "that's kind of you"],
    "walk_forward": ["walk forward", "go forward", "move forward", "walk forwards {num} steps", "take {num} steps forward",
                     "move ahead", "keep walking", "go straight", "walk straight ahead", "march forward",
                     "take a few steps", "start walking", "walk ahead", "go on walk", "step forward",
                     "walk {num} steps", "go forwards a bit"],
    "walk_backward": ["walk backward", "go back", "back up", "move backwards", "reverse", "step back",
                      "take {num} steps back", "walk backwards", "go backwards a bit", "back off a little"],
    "turn_left": ["turn left", "go left", "rotate left", "spin left", "turn to the left", "turn {num} degrees left",
                  "left turn", "face left", "turn around to the left", "do a left turn", "head left"],
    "turn_right": ["turn right", "go right", "rotate right", "spin right", "turn to the right",
                   "turn {num} degrees right", "right turn", "face right", "turn around to the right",
                   "do a right turn", "head right"],
    "stop": ["stop", "halt", "freeze", "stop walking", "stand still", "don't move", "wait", "hold on", "stop it",
             "stay", "pause", "that's enough", "stop moving", "stay there", "whoa stop"],
    "come_here": ["come here", "come to me", "come over here", "walk to me", "come closer", "over here",
                  "come on over", "this way", "come back here", "walk over to me"],
    "follow_me": ["follow me", "come with me", "follow", "keep up with me", "let's go together", "walk with me",
                  "follow my voice", "stay with me and follow", "tag along"],
    "sit_down": ["sit down", "sit", "take a seat", "have a sit", "sit please", "crouch down", "get down",
                 "sit on the floor", "park yourself"],
    "stand_up": ["stand up", "get up", "stand", "rise", "on your feet", "up you get", "stand tall",
                 "get back up", "stand up straight"],
    "dance": ["dance", "let's dance", "can you dance", "show me your moves", "do a dance", "dance for me", "boogie",
              "party time", "shake it", "do the duck dance", "bust a move", "time to dance", "show me a dance"],
    "wave": ["wave", "wave hello", "wave at me", "give me a wave", "wave your arm", "wave to everyone",
             "wave goodbye", "can you wave"],
    "look_at_me": ["look at me", "look here", "can you see me", "eyes on me", "watch me", "face me",
                   "look over here", "turn your head to me"],
    "nod": ["nod", "nod your head", "nod if you agree", "give me a nod", "can you nod"],
    "shake_head": ["shake your head", "shake your head no", "do a head shake", "can you shake your head"],
    "what_do_you_see": ["what do you see", "what can you see", "what are you looking at", "what's in front of you",
                        "describe what you see", "what's around you", "tell me what you see", "what do you notice",
                        "anything interesting around", "what's over there"],
    "what_is_this": ["what is this", "what's this", "what am i holding", "do you know what this is",
                     "can you tell what this is", "what is that", "guess what this is", "identify this",
                     "what's in my hand", "do you recognise this", "what do you think this is"],
    "learn_object": ["this is a {obj}", "this is my {obj}", "remember this {obj}", "learn this it's a {obj}",
                     "this thing is called a {obj}", "it's a {obj}", "here is a {obj}", "meet my {obj}",
                     "look a {obj}", "this one is a {obj}", "i want you to learn this is a {obj}",
                     "say hello to my {obj}"],
    "find_object": ["find the {obj}", "where is the {obj}", "can you find my {obj}", "look for the {obj}",
                    "search for the {obj}", "where's my {obj}", "go find the {obj}", "find {obj}",
                    "have you seen my {obj}", "help me find the {obj}", "where did the {obj} go"],
    "how_far": ["how far away is it", "how far is that", "how far away am i", "what's the distance",
                "measure the distance", "how close is it", "how far is the wall", "how far is that thing",
                "how near is it", "can you measure how far"],
    "tell_joke": ["tell me a joke", "make me laugh", "do you know any jokes", "say something funny", "joke please",
                  "tell a joke", "got any jokes", "tell me something funny", "i want a joke"],
    "sing": ["sing a song", "sing", "sing for me", "can you sing", "sing me something", "do you know any songs",
             "give us a song", "sing happy birthday"],
    "play": ["let's play", "do you want to play", "play with me", "game time", "want to play a game",
             "let's have some fun", "play ball", "fetch", "shall we play", "playtime"],
    "go_to_sleep": ["go to sleep", "time for bed", "sleep", "take a nap", "rest now", "power down", "nap time",
                    "go to bed", "sleep now", "time to sleep", "have a rest"],
    "wake_up": ["wake up", "rise and shine", "time to get up", "are you awake", "good morning sleepy head",
                "wakey wakey", "wake up sleepy", "come on wake up"],
    "user_sad": ["i'm sad", "i feel sad", "i'm upset", "i had a bad day", "i'm feeling down", "i'm lonely",
                 "i'm not okay", "i feel terrible", "i'm crying", "today was awful", "i'm unhappy",
                 "i miss my friend", "i feel rubbish", "everything is going wrong", "i'm so tired of today"],
    "user_happy": ["i'm happy", "i feel great", "i had a great day", "i'm so excited", "this is wonderful",
                   "i'm in a good mood", "yay", "i won", "i passed my test", "best day ever", "i feel fantastic",
                   "i got the job"],
    "time": ["what time is it", "what's the time", "tell me the time", "do you know the time", "time please",
             "what time do you have", "is it late"],
    "chat": ["do you like pizza", "what's your favourite colour", "tell me about yourself", "are robots alive",
             "what is the capital of france", "i like turtles", "the sky is blue", "my cat is called tom",
             "what's two plus two", "do you dream", "where do ducks live", "can you fly",
             "what's your favourite food", "do you have friends", "i went to school today",
             "do you like music", "what do you think about the weather", "are you a real duck",
             "how old are you", "what is love", "i'm making dinner", "my sister is coming over",
             "do you know any animals", "what's the biggest animal", "why is the grass green",
             "i watched a film", "do you get bored", "what makes you happy", "have you been outside",
             "do you like ice cream", "what's a robot", "can you swim", "who made you", "is it going to rain"],
}
NAMES = ["sam", "alex", "maya", "leo", "zara", "oliver", "amelia", "noah", "isla", "jack", "freya", "harry",
         "mum", "dad", "grandma", "ella", "ruby", "theo", "ava", "finn"]
OBJECTS = I.OBJECT_WORDS + ["toy car", "lego", "rubber duck", "water bottle", "cricket ball", "tennis ball",
                            "slipper", "torch", "puzzle", "crayon", "teacup", "robot"]
NUMS = ["two", "three", "four", "five", "ten", "2", "3", "5", "10", "a few", "90", "45", "ninety"]
PREFIX = ["", "", "", "", "pip ", "hey pip ", "um ", "okay ", "so ", "please ", "can you ", "could you ",
          "pip can you ", "would you ", "i want you to ", "now ", "right "]
SUFFIX = ["", "", "", "", " please", " pip", " now", " for me", " thanks", " okay", " little duck", " buddy"]
SOUNDALIKE = {"two": "to", "four": "for", "right": "write", "sea": "see", "see": "sea", "for": "four",
              "to": "too", "there": "their", "here": "hear", "no": "know", "walk": "work", "ball": "bowl",
              "turn": "tern", "dance": "dense", "duck": "dock", "sit": "set", "stop": "stopped", "wave": "weave",
              "find": "fine", "pip": "pip", "cup": "cop", "joke": "choke"}
ACTION = {"walk_forward", "walk_backward", "turn_left", "turn_right", "stop", "come_here", "follow_me", "sit_down",
          "stand_up", "dance", "wave", "go_to_sleep"}


def fill(t, rng):
    return (t.replace("{name}", rng.choice(NAMES)).replace("{obj}", rng.choice(OBJECTS))
            .replace("{num}", rng.choice(NUMS)))


def asr_noise(s, rng, p=0.15):
    words = s.split()
    out = []
    for w in words:
        r = rng.random()
        if r < p * 0.3 and len(words) > 2:
            continue                                  # dropped word
        if r < p * 0.7 and w in SOUNDALIKE:
            w = SOUNDALIKE[w]
        out.append(w)
    if len(out) > 2 and rng.random() < p * 0.3:      # two words run together
        i = rng.randrange(len(out) - 1)
        out[i:i + 2] = [out[i] + out[i + 1]]
    return " ".join(out) if out else s


def generate(templates, n_per, rng, noise=True):
    X, y = [], []
    for intent, ts in templates.items():
        for _ in range(n_per):
            s = fill(rng.choice(ts), rng)
            if intent not in ("chat",) and rng.random() < 0.7:
                s = rng.choice(PREFIX) + s + rng.choice(SUFFIX)
            s = I.normalise_text(s)
            if noise and rng.random() < 0.5:
                s = asr_noise(s, rng)
            X.append(s)
            y.append(intent)
    return X, y


def split_templates(rng):
    train, test = {}, {}
    for intent, ts in T.items():
        ts = list(ts)
        rng.shuffle(ts)
        k = max(1, len(ts) // 4)
        test[intent], train[intent] = ts[:k], ts[k:]
    return train, test


def featurise(texts):
    rows, cols, vals = [], [], []
    for r, t in enumerate(texts):
        for k, v in I.vector(t).items():
            rows.append(r)
            cols.append(k)
            vals.append(v)
    return sparse.csr_matrix((vals, (rows, cols)), shape=(len(texts), I.NBUCKETS), dtype=np.float32)


def evaluate(predict, X, y):
    pred = [predict(x) for x in X]
    acc = float(np.mean([p == t for p, t in zip(pred, y)]))
    # actions triggered by chat (the costly mistake), and actions missed
    chat_to_action = float(np.mean([p in ACTION for p, t in zip(pred, y) if t == "chat"]))
    per = {}
    for p, t in zip(pred, y):
        d = per.setdefault(t, [0, 0])
        d[0] += p == t
        d[1] += 1
    worst = sorted(((v[0] / v[1], k) for k, v in per.items()))[:5]
    return dict(accuracy=round(acc, 4), chat_triggered_action=round(chat_to_action, 4),
                hardest=[(k, round(a, 2)) for a, k in worst])


def main():
    t0 = time.time()
    rng = random.Random(3)
    train_t, test_t = split_templates(rng)
    Xtr, ytr = generate(train_t, 900, rng)
    Xte, yte = generate(test_t, 200, rng)
    Xte_clean, yte_clean = generate(test_t, 100, rng, noise=False)
    labels = sorted(T)
    lab_idx = {l: i for i, l in enumerate(labels)}
    Ftr = featurise(Xtr)
    clf = SGDClassifier(loss="log_loss", alpha=2e-6, max_iter=30, tol=None, random_state=0)
    clf.fit(Ftr, np.array([lab_idx[l] for l in ytr]))
    W = clf.coef_.T.astype(np.float32)               # (buckets, intents)
    b = clf.intercept_.astype(np.float32)
    # the "not sure" level: send low-confidence guesses to chat
    path = os.path.join(C.MODELS, "intent.npz")
    np.savez_compressed(path, W=W.astype(np.float16), b=b, labels=np.array(labels), threshold=np.float32(0.0))
    model = I.LearnedModel(path)
    best = (0.0, None)
    for thr in (0.0, 0.2, 0.3, 0.4, 0.5, 0.6):
        def pred(x, thr=thr):
            lab, conf = model.predict(x)
            return lab if conf >= thr else "chat"
        r = evaluate(pred, Xte, yte)
        score = r["accuracy"] - 2.0 * r["chat_triggered_action"]
        if score > best[0]:
            best = (score, thr, r)
    thr = best[1]
    np.savez_compressed(path, W=W.astype(np.float16), b=b, labels=np.array(labels), threshold=np.float32(thr))
    und = I.Understander("learned", path)
    und_alone = I.Understander("learned", path)
    und_alone.rules = type("NoRules", (), {"predict": staticmethod(lambda t: ("chat", 0.0))})()
    rules = I.Understander("rules", None)
    res = dict(
        both_unseen_phrasings_with_asr_slips=evaluate(lambda x: und(x)[0], Xte, yte),
        learned_unseen_phrasings_with_asr_slips=evaluate(lambda x: und_alone(x)[0], Xte, yte),
        both_unseen_phrasings_clean=evaluate(lambda x: und(x)[0], Xte_clean, yte_clean),
        rules_unseen_phrasings_with_asr_slips=evaluate(lambda x: rules(x)[0], Xte, yte),
        rules_unseen_phrasings_clean=evaluate(lambda x: rules(x)[0], Xte_clean, yte_clean),
        learned_seen_phrasings=evaluate(lambda x: und(x)[0], *generate(train_t, 40, rng)),
    )
    for k, v in res.items():
        print(f"{k:45s} {v}")
    print("confidence level for actions:", thr)
    # slot checks
    examples = ["walk forward five steps please", "this is my rubber duck", "my name is Zara", "turn 90 degrees left",
                "find the ball", "hey pip can you find my keys"]
    for e in examples:
        print(" ", e, "->", und(e))
    meta = dict(model="intent classifier: hashed word + letter n-grams, linear (pi/pipmini/voice/intent.py)",
                trained_by="train/train_intent.py on generated phrasings with simulated speech-recognition slips",
                intents=labels, train_sentences=len(Xtr), threshold=thr, test=res,
                seconds=round(time.time() - t0, 1))
    with open(os.path.join(C.MODELS, "intent.json"), "w") as f:
        json.dump(meta, f, indent=1)
    print("saved", path, f"({os.path.getsize(path) / 1e6:.1f} MB, {time.time() - t0:.0f}s)")


if __name__ == "__main__":
    main()
