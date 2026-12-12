"""
voice - PIP's ears and voice

    wakeword.py  "hey PIP" (A: openWakeWord-feature head, B: your own voice, C: small CNN)
    asr.py       speech to text (A: PocketSphinx + grammar, B: Vosk, C: Whisper) + end-pointing
    intent.py    text -> what you want (learned model + rules) and the details (slots)
    speak.py     text -> sound (A: espeak-ng, B: Piper, C: chirps)

Ears (below) runs the microphone side in its own thread:

    mic -> wake word -> record until quiet -> speech to text -> intent -> on_heard(Heard)

and reports sudden loud noises.  While PIP itself is talking, it does not listen for the wake word
(it would hear its own voice).
"""
import collections
import queue
import threading
import time

import numpy as np

from ..behaviour.world import Heard


def load_fit_limit(asr_name):
    """the limit below which a PocketSphinx answer is not trusted (train/tune_asr_check.py), or None"""
    import json
    import os
    from .. import config as C
    path = os.path.join(C.MODELS, "asr_check.json")
    if asr_name != "sphinx" or not os.path.exists(path):
        return None
    try:
        return float(json.load(open(path))["limit"])
    except Exception:
        return None


class Ears:
    def __init__(self, mic, on_heard, on_event=None, wake=None, asr=None, understander=None, voice=None,
                 listen_without_wake_word=False):
        self.mic = mic
        self.on_heard, self.on_event = on_heard, (on_event or (lambda name: None))
        self.voice = voice
        if wake is None:
            from .wakeword import WakeWord
            wake = WakeWord()
        if asr is None:
            from .asr import make_asr
            asr = make_asr("auto")
        if understander is None:
            from .intent import Understander
            understander = Understander()
        from .asr import Recorder
        self.wake, self.asr, self.und = wake, asr, understander
        self.fit_limit = load_fit_limit(getattr(asr, "name", ""))
        self.recorder = Recorder()
        self.recent = collections.deque(maxlen=13)          # the last second of sound (80 ms blocks)
        self.state = "wait"
        self.open_mic = listen_without_wake_word
        self.noise = 0.003
        self.loud_until = 0.0
        self.jobs = queue.Queue(maxsize=3)
        self.log = []
        self.worker = None

    # ------------------------------------------------------------------ microphone side
    def step(self, block, now=None):
        now = time.monotonic() if now is None else now
        block = np.asarray(block, np.float32)
        e = float(np.sqrt(np.mean(block * block))) + 1e-6
        own_voice = self.voice is not None and self.voice.busy()
        if not own_voice:
            if e > max(0.25, 12 * self.noise) and now > self.loud_until:
                self.on_event("loud_noise")
                self.loud_until = now + 3.0
            self.noise = 0.995 * self.noise + 0.005 * min(e, 0.05)
        if self.state == "wait":
            if own_voice:
                self.wake.feed(np.zeros_like(block))        # keep its clock going, hear nothing
                return None
            self.recorder.background(block)
            self.recent.append((block, e))
            heard = self.wake is not None and self.wake.available() and self.wake.feed(block)
            if heard or self.open_mic and e > 4 * self.noise:
                self.state = "record"
                self.recorder.reset()
                self.on_event("wake_word" if heard else "speech")
                self.log.append((round(now, 2), "wake" if heard else "speech"))
                if not heard:
                    self.recorder.feed(block)
                else:
                    # "hey PIP walk forward" in one breath: the wake word is only sure a moment
                    # after it ends, so keep the speech that ran straight on from it (none if the
                    # speaker paused for PIP to look up)
                    for b in self._still_talking():
                        self.recorder.feed(b)
                self.recent.clear()
            return None
        r = self.recorder.feed(block)
        if r is None:
            return None
        self.state = "wait"
        if len(r) == 0:
            self.on_event("heard_nothing")
            return ""
        self._queue(r, now)
        return r

    def _still_talking(self, hold=2):
        """the blocks since the last pause, if the newest ones are speech; else nothing"""
        quiet = max(self.recorder.ratio * self.recorder.noise, 0.006)
        blocks = list(self.recent)
        if len(blocks) < hold or any(e <= quiet for _, e in blocks[-hold:]):
            return []
        start = len(blocks)
        while start > 0 and blocks[start - 1][1] > quiet:
            start -= 1
        return [b for b, _ in blocks[start:]]

    def _queue(self, audio, now):
        if self.worker is None:              # no thread (tests): understand it now
            self._understand(audio, now)
            return
        try:
            self.jobs.put_nowait((audio, now))
        except queue.Full:
            pass

    def _understand(self, audio, t):
        text, fit = "", None
        if self.asr is not None:
            if getattr(self.asr, "phones", False):
                text, fit = self.asr.transcribe(audio, score=True)
            else:
                text = self.asr.transcribe(audio)
        if not text:
            self.on_event("heard_nothing")
            return None
        intent, slots, conf = self.und(text)
        sure = fit is None or self.fit_limit is None or fit >= self.fit_limit
        h = Heard(text=text, intent=intent, slots=slots, confidence=conf, t=t, fit=fit, sure=sure)
        self.log.append((round(t, 2), "heard", text, intent))
        self.on_heard(h)
        return h

    def _work(self):
        while True:
            job = self.jobs.get()
            if job is None:                  # close(): finish
                return
            audio, t = job
            try:
                self._understand(audio, t)
            except Exception as e:           # a bad recognition must not stop PIP listening
                self.log.append((round(t, 2), "error", repr(e)))

    def close(self, timeout=3.0):
        """stop the speech worker (after the job it is on), so nothing is mid-decode when PIP exits"""
        worker = getattr(self, "worker", None)
        if worker is None or not worker.is_alive():
            return
        while True:                          # drop waiting jobs, then the "finish" mark
            try:
                self.jobs.get_nowait()
            except queue.Empty:
                break
        self.jobs.put(None)
        worker.join(timeout)

    def run_forever(self, stop):
        self.worker = threading.Thread(target=self._work, daemon=True, name="asr")
        self.worker.start()
        while not stop.is_set():
            block = self.mic.read()
            if block is None:
                time.sleep(0.01)
                continue
            self.step(block)
