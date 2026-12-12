"""
asr.py - speech to text, all on the Pi

  A  Sphinx   PocketSphinx with a grammar of the things PIP understands (built from the intent
              training phrases, models/commands.jsgf).  Small, fast, its model comes inside the
              pip package; weak on anything outside the grammar.  Tested in simulation by
              train/test_voice.py.
  B  Vosk     Vosk with the small English model (vosk-model-small-en-us-0.15, ~40 MB, fetched by
              pi/install.sh).  Much better on real voices; free speech or limited to PIP's words.
              Its model could not be downloaded where PIP's software was trained, so it is
              untested there: check it with `python3 -m pipmini.tools.mic_test`.
  C  Whisper  faster-whisper "tiny.en" (int8): the best at free conversation, about 1-2 s per
              sentence on a Pi 5.  Also untested in simulation for the same reason.

make_asr("auto") picks Vosk if its model is installed, else Sphinx.

Utterance end-pointing (Recorder) is energy-based: after the wake word PIP records until 0.7 s
of quiet, or 6 s at most.
"""
import json
import math
import os
import re

import numpy as np

from .. import config as C

RATE = C.AUDIO_RATE
JSGF_FILE = os.path.join(C.MODELS, "commands.jsgf")
VOSK_DIR = os.path.join(C.MODELS, "vosk-model-small-en-us-0.15")
WORDS_FILE = os.path.join(C.MODELS, "commands_words.json")


def to_pcm16(audio):
    a = np.asarray(audio, np.float32)
    return (np.clip(a, -1, 1) * 32767).astype(np.int16).tobytes()


def clean(text):
    t = re.sub(r"[^a-z' ]", " ", text.lower())
    return re.sub(r"\s+", " ", t).strip()


class SphinxASR:
    """model A: PocketSphinx held to PIP's grammar.  A grammar always gives *some* phrase from the
    list, even for words that aren't in it, so each answer is checked: the same sound is decoded a
    second time as free speech sounds (any phones in any order), and the grammar's match score is
    compared with that, per 10 ms frame.  Close = the sound really was that phrase; far below =
    the grammar forced a phrase onto something else (train/tune_asr_check.py sets the limit)."""
    name = "sphinx"

    def __init__(self, jsgf_path=JSGF_FILE, check=True):
        from pocketsphinx import Decoder
        self.dec = Decoder(samprate=RATE, loglevel="FATAL")
        if jsgf_path and os.path.exists(jsgf_path):
            self.dec.set_jsgf_string("pip", open(jsgf_path).read())
            self.dec.activate_search("pip")
        self.search = self.dec.current_search()
        self.phones = False
        if check:
            try:
                from pocketsphinx import get_model_path
                self.dec.add_allphone_file("phones", os.path.join(get_model_path(), "en-us", "en-us-phone.lm.bin"))
                self.phones = True
            except Exception:                        # an older PocketSphinx: no check
                self.phones = False

    def _decode(self, pcm, search):
        self.dec.activate_search(search)
        self.dec.start_utt()
        self.dec.process_raw(pcm, full_utt=True)
        self.dec.end_utt()
        return self.dec.hyp(), self.dec.n_frames()

    def transcribe(self, audio, score=False):
        """the words; with score=True also how well they fit the sound (None if it can't tell)"""
        pcm = to_pcm16(audio)
        h, n = self._decode(pcm, self.search)
        text = clean(h.hypstr) if h is not None else ""
        if not score:
            return text
        if not text or not self.phones:
            return text, None
        hp, _ = self._decode(pcm, "phones")
        self.dec.activate_search(self.search)
        if hp is None:
            return text, None
        # PocketSphinx hands back exp(log score); back to logs, the difference per 10 ms frame, x100
        lg, lp = math.log(max(h.best_score, 1e-300)), math.log(max(hp.best_score, 1e-300))
        return text, round(100.0 * (lg - lp) / max(n, 1), 3)


class VoskASR:
    name = "vosk"

    def __init__(self, model_dir=VOSK_DIR, limit_words=False):
        import vosk
        vosk.SetLogLevel(-1)
        self.model = vosk.Model(model_dir)
        self.grammar = None
        if limit_words and os.path.exists(WORDS_FILE):
            self.grammar = json.dumps(json.load(open(WORDS_FILE)) + ["[unk]"])

    def transcribe(self, audio):
        import vosk
        rec = vosk.KaldiRecognizer(self.model, RATE, self.grammar) if self.grammar else vosk.KaldiRecognizer(self.model, RATE)
        rec.AcceptWaveform(to_pcm16(audio))
        return clean(json.loads(rec.FinalResult()).get("text", ""))


class WhisperASR:
    name = "whisper"

    def __init__(self, size="tiny.en"):
        from faster_whisper import WhisperModel
        self.model = WhisperModel(size, device="cpu", compute_type="int8", cpu_threads=2)

    def transcribe(self, audio):
        segs, _ = self.model.transcribe(np.asarray(audio, np.float32), language="en", beam_size=1,
                                        vad_filter=False, without_timestamps=True)
        return clean(" ".join(s.text for s in segs))


def make_asr(kind="auto"):
    """the best speech recogniser installed, or None"""
    order = {"auto": ["vosk", "sphinx"], "vosk": ["vosk"], "sphinx": ["sphinx"], "whisper": ["whisper"]}[kind]
    for k in order:
        try:
            if k == "vosk" and os.path.isdir(VOSK_DIR):
                return VoskASR()
            if k == "sphinx":
                return SphinxASR()
            if k == "whisper":
                return WhisperASR()
        except Exception:                          # not installed: try the next
            continue
    return None


class Recorder:
    """collects one utterance after the wake word: stops after `quiet_s` of silence"""

    def __init__(self, quiet_s=0.7, max_s=6.0, min_s=0.4, wait_s=4.0, ratio=3.0):
        self.quiet_s, self.max_s, self.min_s, self.wait_s = quiet_s, max_s, min_s, wait_s
        self.ratio = ratio
        self.noise, self.heard_blocks = 0.003, 0
        self.reset()

    def reset(self):
        self.parts, self.n, self.started, self.quiet, self.waited = [], 0, False, 0, 0

    def background(self, block):
        """keep an estimate of the room's noise level while not recording"""
        e = float(np.sqrt(np.mean(np.square(block)))) + 1e-6
        self.heard_blocks += 1
        k = max(0.02, 1.0 / self.heard_blocks)          # learn quickly at first, then slowly
        self.noise = (1 - k) * self.noise + k * min(e, 0.05)

    def feed(self, block):
        """returns the finished utterance (float array), "" if nothing was said, or None to go on"""
        block = np.asarray(block, np.float32)
        e = float(np.sqrt(np.mean(np.square(block)))) + 1e-6
        loud = e > max(self.ratio * self.noise, 0.006)
        self.parts.append(block)
        self.n += len(block)
        if loud:
            self.started, self.quiet = True, 0
        elif self.started:
            self.quiet += len(block)
        else:
            self.waited += len(block)
        if not self.started and self.waited > self.wait_s * RATE:
            self.reset()
            return ""
        if self.started and (self.quiet > self.quiet_s * RATE or self.n > self.max_s * RATE):
            audio = np.concatenate(self.parts)
            self.reset()
            return audio if len(audio) > self.min_s * RATE else ""
        return None


def build_grammar(phrases, path=JSGF_FILE, words_path=WORDS_FILE):
    """write the JSGF grammar (and word list) for the phrases PIP should understand"""
    try:
        from pocketsphinx import Decoder
        d = Decoder(samprate=RATE, loglevel="FATAL")
        known = lambda w: d.lookup_word(w) is not None          # noqa: E731
    except Exception:
        known = lambda w: True                                  # noqa: E731
    keep = sorted({p for p in (clean(x) for x in phrases) if p and all(known(w) for w in p.split())})
    with open(path, "w") as f:
        f.write("#JSGF V1.0;\ngrammar pip;\npublic <cmd> = [hey] [pip] ( " + " | ".join(keep) + " ) [please] [pip];\n")
    words = sorted({w for p in keep for w in p.split()} | {"hey", "pip", "please"})
    with open(words_path, "w") as f:
        json.dump(words, f)
    return len(keep), len(words)
