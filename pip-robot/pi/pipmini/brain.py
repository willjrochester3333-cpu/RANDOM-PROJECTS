"""
brain.py - PIP, all together

    motion   50 Hz      motion/controller.py   servos, balance, falls, gestures, where the head looks
    vision   ~10 fps    vision/__init__.py     faces, toys, light, movement, distance
    ears     12.5 /s    voice/__init__.py      wake word, speech to text, meaning
    voice    as needed  voice/speak.py         speech and chirps, jaw follows the sound
    main     10 Hz      senses -> feelings (emotion/core.py) -> what to do (behaviour/engine.py),
                        eye LEDs (emotion/expression.py)

On the robot each part runs in its own thread (Brain.run).  In simulation everything is stepped
together in sim time (Brain.sim_step), so tests are repeatable.

    python3 -m pipmini            # on the Pi
"""
import collections
import threading
import time

from . import config as C
from .behaviour.engine import Engine
from .behaviour.world import World
from .emotion.core import Emotions
from .emotion.expression import Expression, rainbow
from .motion.controller import Motion, run_forever as motion_forever


class Brain:
    def __init__(self, robot, clock=None, use_vision=True, use_ears=True, voice_engine="auto", motion_model="auto",
                 chat=None, asr="auto"):
        self.robot = robot
        self.clock = clock or time.monotonic
        self.world = World()
        self.motion = Motion(robot, model=motion_model)
        self.emotions = Emotions(clock=self.clock)
        from .voice.speak import Voice
        self.voice = Voice(robot.speaker, on_jaw=self.motion.set_jaw, engine=voice_engine, clock=self.clock)
        self.vision = None
        if use_vision:
            from .vision import Vision
            self.vision = Vision(robot, self.world, self.motion)
        self.engine = Engine(self.motion, self.emotions, speak=self.speak, world=self.world, chat=chat,
                             recogniser=self.vision)
        self.heard_q = collections.deque()
        self.ear_events = collections.deque()
        self.ears = None
        if use_ears:
            from .voice import Ears
            from .voice.asr import make_asr
            self.ears = Ears(robot.mic, on_heard=self.heard_q.append, on_event=self.ear_events.append,
                             voice=self.voice, asr=make_asr(asr) if asr != "auto" else None)
        self.known_faces = {}             # track id -> first seen
        self.face_gone_at = None
        self.loud_until = 0.0
        self.t = 0.0
        self.sim_t = 0.0
        self.trace = []                   # (t, what, detail): the story of a run, for tests and the log
        self.stop_flag = threading.Event()

    # ------------------------------------------------------------------ outputs
    def speak(self, text):
        feeling, level = self.emotions.dominant()
        ex = Expression(feeling, level, self.emotions.pad())
        self.trace.append((round(self.t, 2), "say", text))
        self.voice.say(text, ex.voice)

    def eyes(self):
        """colours for the LED ring: what PIP is doing first, then how it feels"""
        n = C.LED_COUNT
        cur = self.engine.current.name if self.engine.current else None
        if cur == "dance":
            return rainbow(self.t, n)
        if self.ears is not None and self.ears.state == "record":
            return Expression("listening", 0.8, self.emotions.pad()).leds(self.t, n)
        if cur == "sleep":
            return Expression("sleepy", 0.2, self.emotions.pad()).leds(self.t, n)
        feeling, level = self.emotions.dominant()
        return Expression(feeling, level, self.emotions.pad()).leds(self.t, n)

    # ------------------------------------------------------------------ the 10 Hz tick
    def tick(self, dt=0.1):
        self.t += dt
        now = self.clock()
        w, em = self.world, self.emotions
        w.t = self.t
        w.body = self.motion.mode
        w.speaking = self.voice.busy(0.0)
        w.head_yaw, w.head_pitch = self.motion.head_direction()
        # what the eye noticed
        if self.vision is not None:
            for ev in self.vision.pop_events():
                if ev in ("dark", "light"):
                    em.event(ev)
                    self.trace.append((round(self.t, 2), "event", ev))
            ids = {f.person for f in w.faces}
            if ids:
                w.last_face_seen = self.t
            for pid in ids - set(self.known_faces):
                self.known_faces[pid] = self.t
                em.event("face_seen", person=pid)
                self.trace.append((round(self.t, 2), "event", f"face_seen {pid}"))
            if ids:
                self.face_gone_at = None
            elif self.known_faces and self.face_gone_at is None:
                self.face_gone_at = self.t
            if self.face_gone_at is not None and self.t - self.face_gone_at > 4.0:
                em.event("face_lost")
                self.known_faces.clear()
                self.face_gone_at = None
        # what the ears noticed
        while self.ear_events:
            ev = self.ear_events.popleft()
            self.trace.append((round(self.t, 2), "ears", ev))
            if ev == "wake_word":
                em.event("wake_word")
                self.motion.gesture("head_tilt")
            elif ev == "loud_noise":
                em.event("loud_noise")
                self.loud_until = self.t + 1.0
        w.loud = self.t < self.loud_until
        while self.heard_q:
            h = self.heard_q.popleft()
            self.trace.append((round(self.t, 2), "heard", f"{h.text} -> {h.intent}"))
            self.engine.heard(h)
        # what the body felt
        self.engine.body_events(self.motion.pop_events())
        em.update(dt)
        before = self.engine.current.name if self.engine.current else None
        now_doing = self.engine.tick(dt)
        if now_doing != before and now_doing is not None:
            self.trace.append((round(self.t, 2), "behaviour", now_doing))
        self.robot.leds.show(self.eyes())
        return now_doing

    # ------------------------------------------------------------------ on the robot
    def run(self, seconds=None):
        stop = self.stop_flag
        threads = [threading.Thread(target=motion_forever, args=(self.motion,), kwargs=dict(stop=stop),
                                    daemon=True, name="motion")]
        if self.vision is not None:
            threads.append(threading.Thread(target=self.vision.run_forever, args=(stop,), daemon=True, name="vision"))
        if self.ears is not None:
            threads.append(threading.Thread(target=self.ears.run_forever, args=(stop,), daemon=True, name="ears"))
        self.voice.start()
        for th in threads:
            th.start()
        self.speak("Hello! I'm PIP!")
        t_end = None if seconds is None else time.monotonic() + seconds
        nxt = time.monotonic()
        try:
            while not stop.is_set() and (t_end is None or time.monotonic() < t_end):
                self.tick(0.1)
                nxt += 0.1
                time.sleep(max(0.0, nxt - time.monotonic()))
        except KeyboardInterrupt:
            pass
        finally:
            # stop every thread before Python exits: one still inside a model (onnxruntime) when the
            # interpreter shuts down can abort it, and the motion thread must not move the servos
            # again after they are relaxed
            stop.set()
            for th in threads:
                th.join(timeout=3.0)
            if self.ears is not None and hasattr(self.ears, "close"):
                self.ears.close()
            if hasattr(self.voice, "stop"):
                self.voice.stop()
            self.robot.leds.show([])
            self.robot.servos.relax()

    # ------------------------------------------------------------------ in simulation (sim time)
    def sim_step(self, dt=0.02):
        """one 20 ms servo period: motion, physics, and (on their beats) ears, eyes and the brain"""
        k = int(round(self.sim_t / dt))
        self.motion.tick(dt)
        self.robot.step(dt)
        self.sim_t += dt
        if self.ears is not None and k % 4 == 0:              # 80 ms microphone blocks
            self.ears.step(self.robot.mic.read(), now=self.sim_t)
        if self.vision is not None and k % 5 == 2:            # 10 frames a second
            self.vision.step(now=self.sim_t)
        if k % 5 == 4:
            self.tick(0.1)
