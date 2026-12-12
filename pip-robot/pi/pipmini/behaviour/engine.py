"""
engine.py - what PIP does next.

Ten times a second every behaviour rates how much it wants to run (its utility) from the
blackboard (world.py) and PIP's feelings and needs (emotion/core.py).  The highest wins, with
a little stickiness so PIP doesn't dither.  The winner drives the body (motion controller),
the voice (say) and, through the feelings, the eyes.

Behaviours, roughly from most to least urgent:
    fallen      on the floor: ask for help, wiggle to show it's trying
    command     do what it was just asked
    obstacle    something close in front while walking: stop and turn away
    greet       a new face: wave and say hello
    comfort     its person sounds sad: lean in, say something kind
    play        a toy is in view: get excited, watch it, step towards it
    dance       music, or asked to dance
    explore     curious and nobody around: look about, potter forward
    seek        lonely: look around and call out
    sleep       tired or dark: sit, slow breathing eyes
    idle        content: small sways, glances, the odd happy noise
Head tracking (look at the nearest face, or the toy) runs underneath whichever wins.
"""
import random

from . import talk
from .world import World

STAY_PUT = ("play", "explore", "seek")      # behaviours that would walk PIP off on its own
COMMAND_MOVES = {                  # intent -> (forward m/s, turn rad/s, seconds)
    "walk_forward": (0.04, 0.0, 4.0), "walk_backward": (-0.015, 0.0, 3.0),
    "turn_left": (0.0, 0.35, 3.0), "turn_right": (0.0, -0.35, 3.0), "come_here": (0.04, 0.0, 5.0),
}
GESTURE_FOR = {"wave": "wave", "nod": "nod", "shake_head": "shake", "look_at_me": "lean_in",
               "praise": "fist_pump", "scold": "cover_face", "greeting": "wave", "goodbye": "wave",
               "user_sad": "lean_in", "user_happy": "bounce", "thanks": "nod", "tell_joke": "wiggle",
               "sing": "bob", "how_are_you": "bob", "name": "fist_pump", "play": "bounce",
               "what_is_this": "head_tilt", "learn_object": "nod", "introduce": "wave"}
EMOTION_EVENT_FOR = {"praise": "praise", "scold": "scold", "greeting": "greeting", "goodbye": "goodbye",
                     "user_sad": "user_sad", "user_happy": "user_happy", "tell_joke": "joke",
                     "play": "played", "thanks": "praise", "dance": "music"}


# what the eye's toy finder calls things (vision/objects.py), and words people use for them
TOYS = ("ball", "duck", "teddy", "block", "car")
GLANCE_OK = ("explore", "idle", "seek", "greet")       # behaviours a glimpsed face may interrupt
SAME_AS = {"mug": "cup", "teddy bear": "teddy", "bear": "teddy", "toy duck": "duck", "rubber duck": "duck",
           "brick": "block", "lego": "block", "mobile": "phone", "drink": "bottle", "football": "ball"}


class Behaviour:
    name = "base"

    def utility(self, eng):
        return 0.0

    def start(self, eng):
        pass

    def step(self, eng, dt):
        """return False when finished"""
        return True


class Fallen(Behaviour):
    name = "fallen"

    def utility(self, eng):
        return 10.0 if eng.world.body in ("falling", "fallen") else 0.0

    def start(self, eng):
        self.t, self.next_plea = 0.0, 1.0

    def step(self, eng, dt):
        self.t += dt
        if self.t >= self.next_plea:
            eng.say("fell")
            self.next_plea = self.t + 25.0
        return eng.world.body in ("falling", "fallen")


class Command(Behaviour):
    name = "command"
    ASK_AGAIN_GAP_S = 30.0     # asked "say that again?" this recently: just tilt the head.  A false
    #                            wake in the middle of people talking shouldn't keep interrupting them

    TURN_DEG = 60.0            # "turn left": this far, measured with the gyro, however fast the legs turn
    TURN_DEG_PER_S = 6.0       # ... giving up after the time this slow a turn would take
    STAY_SEATED_S = 60.0       # after "sit down", nothing but you gets PIP up for this long
    STAY_AFTER_STOP_S = 20.0   # after "stop", it stays put this long

    def __init__(self):
        self.pending = None
        self.t = 0.0
        self.move = None
        self.intent = None         # what the move is for ("come_here", ...)
        self.turn_goal = None      # (heading at the start, degrees to turn)

    def utility(self, eng):
        if self.pending is not None or self.move is not None:
            return 8.0
        return 0.0

    def start(self, eng):
        self.t = 0.0

    def step(self, eng, dt):
        if self.pending is not None:
            h, self.pending = self.pending, None
            self.handle(eng, h)
        if self.move is not None:
            vx, wz, secs = self.move
            self.t += dt
            if eng.world.body in ("fallen", "falling"):
                self.move = None
                return False
            turned_enough = False
            if self.turn_goal is not None:
                start, deg = self.turn_goal
                turned_enough = abs(float(getattr(eng.motion, "heading", 0.0)) - start) >= deg - 3.0
            if self.t < secs and not turned_enough:
                eng.motion.walk(vx, wz)
                return True
            eng.motion.stop()
            self.move = self.turn_goal = None
        return False

    def handle(self, eng, h):
        it, slots = h.intent, h.slots
        if not getattr(h, "sure", True) and it != "chat":
            eng.motion.gesture("head_tilt")             # probably misheard: ask rather than act on it
            if eng.t - eng.last_asked_again > self.ASK_AGAIN_GAP_S:
                eng.say("unknown")
                eng.last_asked_again = eng.t
            return
        w = eng.world
        face = w.nearest_face()
        name = w.names.get(face.person, "") if face else ""
        ev = EMOTION_EVENT_FOR.get(it)
        if ev:
            eng.emotions.event(ev, person=face.person if face else None)
        if it in GESTURE_FOR:
            eng.motion.gesture(GESTURE_FOR[it])
        if it in COMMAND_MOVES:
            vx, wz, secs = COMMAND_MOVES[it]
            n = slots.get("number")
            self.turn_goal = None
            if n and it.startswith("walk"):
                secs = min(15.0, max(1.0, float(n) * 1.2))     # about a step a second
            elif it.startswith("turn"):
                deg = min(360.0, max(10.0, abs(float(n)))) if n else self.TURN_DEG
                self.turn_goal = (float(getattr(eng.motion, "heading", 0.0)), deg)
                secs = min(20.0, deg / self.TURN_DEG_PER_S + 1.0)
            self.move, self.t, self.intent = (vx, wz, secs), 0.0, it
            eng.stay_until = -1e9
            eng.say(it)
        elif it == "stop":
            self.move = None
            eng.motion.stop()
            eng.stay_until = eng.t + self.STAY_AFTER_STOP_S        # "Okay, I'll stay here!"
            eng.say("stop")
        elif it == "sit_down":
            eng.motion.sit()
            eng.stay_until = eng.t + self.STAY_SEATED_S
            eng.say("sit_down")
        elif it == "stand_up":
            eng.motion.stand()
            eng.stay_until = -1e9
            eng.say("stand_up")
        elif it == "dance":
            eng.stay_until = -1e9
            eng.dance_requested = 12.0
            eng.say("dance")
        elif it == "follow_me":
            eng.follow = 20.0
            eng.say("follow_me")
        elif it == "go_to_sleep":
            eng.sleep_requested = True
            eng.say("go_to_sleep")
        elif it == "wake_up":
            eng.sleep_requested = False
            eng.emotions.event("light")
            eng.say("wake_up")
        elif it == "what_do_you_see":
            eng.say("what_do_you_see", seen=talk.describe_seen(w.things, w.faces))
        elif it == "what_is_this":
            th = eng.recognise_held()
            if th:
                eng.emotions.event("new_object")
                eng.say("what_is_this", thing=th)
            else:
                eng.say("what_is_this_unknown")
        elif it == "learn_object":
            thing = slots.get("object", "thing")
            if eng.learn_held(thing):
                eng.emotions.event("object_learned")
            eng.say("learn_object", thing=thing)
        elif it == "find_object":
            thing = slots.get("object", "ball")
            eng.searching = (thing, 20.0)
            eng.say("find_object", thing=thing)
        elif it == "how_far":
            d = w.laser if w.laser is not None else w.sonar
            if d is None:
                eng.say("how_far_unknown")
            else:
                eng.say("how_far", dist=f"{d * 100:.0f} centimetres" if d < 1 else f"{d:.1f} metres")
        elif it == "how_are_you":
            eng.say("how_are_you", feeling=eng.emotions.dominant()[0])
        elif it == "introduce":
            person = slots.get("person", "friend")
            if face is not None:
                w.names[face.person] = person
            eng.say("introduce", person=person)
        elif it == "chat" and eng.chat is not None:
            eng.say_text(eng.chat.reply(h.text, eng.emotions.describe()))
        else:
            eng.say(it, name=name)


class Obstacle(Behaviour):
    """something close ahead while walking forward: stop, back off a little, then turn until the way
    is clear.  It outranks commands, so "walk forward ten steps" can't walk PIP into a wall."""
    name = "obstacle"
    NEAR_M = 0.20          # chest to the obstacle (the feet reach a few cm further forward)
    CLEAR_M = 0.40         # turn until there is this much room ahead ...
    CLEAR_S = 0.4          # ... for this long (one missed echo reads as "far" and mustn't end the turn)
    BACK_S = 1.2
    SAY_GAP_S = 30.0       # boxed in, it may back off again and again: say so once in a while, not every time
    last_said = -1e9

    def utility(self, eng):
        if eng.current is self:
            return 9.5
        w = eng.world
        d = w.sonar_steady
        if d is None or d >= self.NEAR_M or w.body != "walk" or getattr(eng.motion, "vx", 0.0) <= 0.0:
            return 0.0
        cur = eng.current
        if cur is not None and cur.name == "play":
            toy = eng.toy(near=getattr(cur, "target", None))
            if toy is not None and toy.distance is not None and abs(toy.distance - d) < 0.1:
                return 0.0                      # that's the toy PIP is walking up to
        return 9.5

    def start(self, eng):
        self.t, self.phase = 0.0, "back"
        cmd = eng.command
        came = cmd.move is not None and cmd.intent == "come_here"
        cmd.move = cmd.turn_goal = None                     # a walk command doesn't carry on afterwards
        eng.motion.stop()
        if came:              # walking to someone who called: it's most likely their legs, so PIP has
            self.phase = "done"                             # arrived (no backing away or turning its back)
            eng.emotions.event("task_done")
            eng.say("arrived")
            return
        eng.emotions.event("obstacle")
        if eng.t - self.last_said > self.SAY_GAP_S:
            eng.say("obstacle")
            self.last_said = eng.t
        self.turn = random.choice([-0.35, 0.35])
        self.heading0 = float(getattr(eng.motion, "heading", 0.0))

    def step(self, eng, dt):
        self.t += dt
        if self.phase == "done":
            return False
        if self.phase == "back":
            if self.t < self.BACK_S:
                eng.motion.walk(-0.015, 0.0)
                return True
            self.phase, self.t, self.clear_t = "turn", 0.0, 0.0
            self.heading0 = float(getattr(eng.motion, "heading", 0.0))
        d = eng.world.sonar
        self.clear_t = self.clear_t + dt if d is None or d > self.CLEAR_M else 0.0
        turned = abs(float(getattr(eng.motion, "heading", 0.0)) - self.heading0)
        if self.t < 10.0 and not (turned > 30.0 and self.clear_t >= self.CLEAR_S):
            eng.motion.walk(0.0, self.turn)
            return True
        eng.motion.stop()
        return False


class Greet(Behaviour):
    name = "greet"
    t = 0.0

    def utility(self, eng):
        if eng.current is self and self.t < 2.5:
            return 5.0                          # finish saying hello once started
        f = eng.world.nearest_face()
        if f is None or f.person in eng.greeted:
            return 0.0
        return 5.0

    def start(self, eng):
        f = eng.world.nearest_face()
        eng.greeted.add(f.person)
        known = f.person in eng.world.names
        eng.emotions.event("greeting" if known else "face_seen", person=f.person)
        eng.motion.gesture("wave")
        if known:
            eng.say("greeting", name=eng.world.names[f.person])
        else:
            eng.say("new_face")
        self.t = 0.0

    def step(self, eng, dt):
        self.t += dt
        return self.t < 2.5


class Comfort(Behaviour):
    name = "comfort"

    def utility(self, eng):
        return 4.5 * eng.emotions.level["concerned"] if eng.emotions.level["concerned"] > 0.4 else 0.0

    def start(self, eng):
        eng.motion.gesture("lean_in")
        self.t = 0.0

    def step(self, eng, dt):
        self.t += dt
        return self.t < 3.0


class Play(Behaviour):
    """go to a toy and play with it.  The head keeps looking where the toy is (from the body, kept
    fixed to the room with the gyro, so it stays right while PIP turns); PIP turns on the spot until
    the toy is ahead, then walks to it, then bounces about beside it.

    Checking it is a toy: while PIP looks straight at a real toy the toy finder sees it most of the
    time.  A pattern on the floor that looked like a toy from one angle mostly isn't seen again, so
    if it is seen in under a third of the looks it was not a toy; that spot is ignored for a while."""
    name = "play"
    LOST_S = 1.0           # not seen for this long: stand still and look for it
    CHECK_S = 3.0          # look at it this long before judging whether it is a toy
    SEEN_SHARE = 0.35      # ... and it must be in the picture at least this share of that time
    BORED_S = 30.0         # a spot that turned out not to be a toy is ignored this long
    PLAY_S = 6.0           # bouncing about next to the toy
    DONE_S = 60.0          # then that toy is left alone this long

    def utility(self, eng):
        toy = eng.toy()
        if toy is None:
            return 0.0
        e = eng.emotions
        return 2.0 + 2.0 * max(e.level["playful"], e.level["excited"])

    def start(self, eng):
        self.t = 0.0
        self.target = None                  # (room bearing, body pitch) of the toy being played with
        # back to the same toy after a short interruption: no new hello to it
        toy, last = eng.toy(), eng.last_play_target
        heading = float(getattr(eng.motion, "heading", 0.0) or 0.0)
        self.said = (toy is not None and toy.body_yaw is not None and last is not None
                     and eng.t - eng.last_play_t < 10.0 and abs(toy.body_yaw - heading - last[0]) < 20.0)
        self.looked = self.seen = 0.0
        self.near_t = 0.0
        eng.stop_head_gestures()

    def step(self, eng, dt):
        self.t += dt
        eng.last_play_t = eng.t
        toy = eng.toy(near=self.target)
        if toy is None:
            eng.motion.stop()
            return False
        heading = float(getattr(eng.motion, "heading", 0.0) or 0.0)
        w = eng.world
        # where it is from the body (fixed to the room by the vision, so it doesn't drift as PIP turns)
        body = toy.body_yaw if toy.body_yaw is not None else w.head_yaw + toy.yaw
        up = toy.body_pitch if toy.body_pitch is not None else w.head_pitch + toy.pitch
        self.target = (body - heading, up)
        eng.last_play_target = self.target
        if not self.said:
            eng.emotions.event("toy_seen")
            eng.say("toy")
            eng.motion.gesture("bounce")
            self.said = True
        eng.motion.look_at(body, up)
        # is it really a toy?
        hy, hp = eng.motion.head_direction()
        if abs(body - hy) < 20 and abs(up - hp) < 15:
            self.looked += dt
            self.seen += dt if toy.age < 0.4 else 0.0
        if self.looked >= self.CHECK_S and self.seen < self.SEEN_SHARE * self.looked:
            eng.ignore_spot(toy, self.BORED_S)
            eng.motion.stop()
            return False
        near = toy.distance is not None and toy.distance < 0.15
        if toy.age > self.LOST_S:
            eng.motion.stop()                                   # look for it where it was
        elif abs(body) < 15 and not near and w.body in ("stand", "walk"):
            eng.motion.walk(0.03, -0.01 * body)
        elif abs(body) >= 15:
            eng.motion.walk(0.0, -0.015 * body)
        else:
            eng.motion.stop()
            if near:
                self.near_t += dt
                if not eng.motion.busy() and random.random() < 0.1:
                    eng.motion.gesture(random.choice(["bounce", "wiggle", "bob"]))
        if self.near_t > self.PLAY_S or self.t > 30.0:
            eng.emotions.event("played")
            eng.motion.stop()
            eng.ignore_spot(toy, self.DONE_S, why="played with")    # something else for a while
            return False
        return True


class Dance(Behaviour):
    name = "dance"

    def utility(self, eng):
        return 6.0 if eng.dance_requested > 0 else 0.0

    def start(self, eng):
        self.t, self.k = 0.0, 0
        eng.emotions.event("music")

    def step(self, eng, dt):
        self.t += dt
        eng.dance_requested -= dt
        if not eng.motion.busy():
            eng.motion.gesture(["wiggle", "bounce", "bob", "fist_pump", "hug"][self.k % 5])
            self.k += 1
        if eng.dance_requested <= 0:
            eng.emotions.event("task_done")
            eng.say("proud_dance") if False else None
            return False
        return True


class Explore(Behaviour):
    name = "explore"

    def utility(self, eng):
        if eng.world.faces or eng.world.light < 0.15:
            return 0.0
        e = eng.emotions
        return 1.0 + 2.0 * e.level["curious"] + 1.5 * max(0.0, 0.5 - e.drive["novelty"])

    def start(self, eng):
        self.t, self.phase = 0.0, 0
        eng.motion.gesture("look_around")

    def step(self, eng, dt):
        self.t += dt
        if self.phase == 0 and self.t > 3.0 and not eng.motion.busy():
            self.phase, self.t = 1, 0.0
            eng.gaze = (0.0, -15.0)          # walk watching the floor ahead, like a duckling
        if self.phase == 1:
            d = eng.world.sonar
            if d is None or d > 0.3:
                eng.motion.walk(0.03, random.uniform(-0.1, 0.1) if random.random() < 0.02 else 0.0)
            else:
                eng.motion.walk(0.0, 0.3)
            if self.t > 6.0:
                eng.motion.stop()
                eng.gaze = None
                eng.emotions.set_drive("novelty", eng.emotions.drive["novelty"] + 0.1)
                return False
        return True


class Seek(Behaviour):
    name = "seek"

    def utility(self, eng):
        e = eng.emotions
        if eng.world.faces:
            return 0.0
        return 3.0 * max(0.0, 0.4 - e.drive["company"]) / 0.4

    def start(self, eng):
        self.t = 0.0
        eng.motion.gesture("look_around")
        eng.say("lonely")

    def step(self, eng, dt):
        self.t += dt
        return self.t < 5.0


class Sleep(Behaviour):
    name = "sleep"

    def utility(self, eng):
        e = eng.emotions
        dark = eng.world.light < 0.1
        if eng.sleep_requested:
            return 6.5
        return 3.0 * e.level["sleepy"] + (1.5 if dark else 0.0) + 2.0 * max(0.0, 0.3 - e.drive["energy"]) / 0.3

    def start(self, eng):
        eng.motion.sit()
        eng.motion.gesture("droop")
        self.t = 0.0
        if eng.emotions.level["sleepy"] > 0.5:
            eng.say("sleepy")

    def step(self, eng, dt):
        self.t += dt
        eng.emotions.set_drive("energy", eng.emotions.drive["energy"] + dt / 600.0)
        if eng.world.faces and not eng.sleep_requested and self.t > 5.0:
            eng.motion.stand()
            return False
        return self.t < 60.0 or eng.sleep_requested


class Idle(Behaviour):
    name = "idle"

    def utility(self, eng):
        return 1.0

    def start(self, eng):
        self.t, self.next = 0.0, random.uniform(2.0, 5.0)

    def step(self, eng, dt):
        self.t += dt
        if self.t > self.next and not eng.motion.busy():
            feeling = eng.emotions.dominant()[0]
            from ..emotion.expression import STYLE
            w = eng.world
            if not w.faces and w.t - w.last_face_seen > 10.0 and random.random() < 0.5:
                eng.motion.gesture("look_up")          # grown-ups' faces are high above a little duck
            else:
                eng.motion.gesture(STYLE[feeling][2] if random.random() < 0.6 else "idle_sway")
            self.next = self.t + random.uniform(3.0, 8.0)
        return self.t < 15.0


class Engine:
    def __init__(self, motion, emotions, speak, world=None, chat=None, recogniser=None):
        self.motion, self.emotions = motion, emotions
        self.speak = speak                    # function(text, style) -> None
        self.world = world or World()
        self.chat = chat
        self.recogniser = recogniser          # vision.Vision (recognise_centre, learn_centre) or None
        self.command = Command()
        self.behaviours = [Fallen(), self.command, Obstacle(), Greet(), Comfort(), Play(), Dance(),
                           Explore(), Seek(), Sleep(), Idle()]
        self.current, self.started = None, 0.0
        self.greeted = set()
        self.dance_requested = 0.0
        self.follow = 0.0
        self.searching = None
        self.sleep_requested = False
        self.glimpse_until = -1e9
        self.gaze = None                      # where to look when there is no face (behaviours set it)
        self.ignored = []                     # (room bearing, body pitch, until): not toys after all
        self.last_asked_again = -1e9
        self.stay_until = -1e9                # told to sit (or stop): no wandering off until then
        self.last_play_t = -1e9
        self.last_play_target = None
        self.log = []
        self.t = 0.0

    # ------------------------------------------------------------ helpers for behaviours
    def say(self, key, **kw):
        self.say_text(talk.say(key, **kw))

    def say_text(self, text):
        self.log.append((round(self.t, 2), "say", text))
        self.speak(text)

    def toy(self, near=None):
        """the most likely toy in view (or just seen), leaving out spots that turned out not to be
        toys; near=(room bearing, pitch) keeps to the one being played with while it is there"""
        heading = float(getattr(self.motion, "heading", 0.0) or 0.0)
        self.ignored = [x for x in self.ignored if x[2] > self.t]
        best, stick = None, None
        for t in self.world.things:
            if t.label not in TOYS:
                continue
            if t.body_yaw is not None:
                az = t.body_yaw - heading
                if any(abs(az - a) < 12 and abs(t.body_pitch - p) < 12 for a, p, _ in self.ignored):
                    continue
                if near is not None and abs(az - near[0]) < 15 and abs(t.body_pitch - near[1]) < 15:
                    if stick is None or t.score > stick.score:
                        stick = t
            if best is None or t.score > best.score:
                best = t
        return stick or best

    def ignore_spot(self, thing, secs, why="not a toy after all"):
        if thing.body_yaw is None:
            return
        heading = float(getattr(self.motion, "heading", 0.0) or 0.0)
        self.ignored.append((thing.body_yaw - heading, thing.body_pitch, self.t + secs))
        self.log.append((round(self.t, 2), "event", f"{why} ({thing.label})"))

    def stop_head_gestures(self):
        """a look-around swings the head on its own; stop it before aiming the head somewhere"""
        if getattr(self.motion, "clip_name", None) in ("look_around", "look_up", "idle_sway"):
            self.motion.cancel_gesture()

    def find(self, word):
        """the thing in view that a spoken word means (a class the eye knows, or a taught name)"""
        w = self.world
        if word in ("toy", "toys"):
            return self.toy()
        t = w.best_thing(word)
        if t is None and word in SAME_AS:
            t = w.best_thing(SAME_AS[word])
        return t

    def recognise_held(self):
        t = self.world.best_thing()
        if self.recogniser is not None:
            name = self.recogniser.recognise_centre()
            if name:
                return name
        return t.label if t else None

    def learn_held(self, name):
        if self.recogniser is not None:
            return self.recogniser.learn_centre(name)
        return False

    # ------------------------------------------------------------ input
    def heard(self, h):
        """a new utterance (voice/intent.py result)"""
        self.world.heard = h
        if h.intent in ("wake_word",):
            return
        self.command.pending = h
        self.emotions.event("spoken_to")

    def body_events(self, events):
        for ev in events:
            self.log.append((round(self.t, 2), "body", ev))
            if ev == "fell":
                self.emotions.event("fell")
            elif ev == "upright_again":
                self.emotions.event("helped_up")
                self.say("helped_up")
            elif ev == "picked_up":
                self.emotions.event("picked_up")
                self.say("picked_up")
            elif ev == "put_down":
                self.emotions.event("put_down")
                self.say("put_down")

    # ------------------------------------------------------------ the 10 Hz tick
    def tick(self, dt):
        self.t += dt
        w = self.world
        scores = {b.name: b.utility(self) for b in self.behaviours}
        if self.t < self.stay_until:          # "sit down" means stay sitting: a toy, a look-about or
            for name in STAY_PUT:              # missing someone mustn't get PIP up again a second later
                scores[name] = 0.0
        best = max(self.behaviours, key=lambda b: scores[b.name])
        cur = self.current
        if cur is None or (best is not cur and scores[best.name] > scores[cur.name] + 0.5):
            if cur is not None and cur.name in ("command", "play", "explore", "obstacle"):
                self.motion.stop()
            if cur is not None and cur.name == "sleep" and best.name != "sleep":
                self.motion.stand()                 # wake up properly: on its feet again
            self.current = best
            self.gaze = None
            self.log.append((round(self.t, 2), "behaviour", best.name))
            best.start(self)
        if not self.current.step(self, dt):
            if self.current.name == "sleep":
                self.motion.stand()
            self.current = None
        # head tracking underneath: the nearest face, unless a behaviour is steering the head
        if self.searching is not None:
            self.motion.look_at(None)               # the search's look-around steers the head
        elif self.current is None or self.current.name not in ("play",):
            f = w.nearest_face()
            if f is not None:
                # aim at where the face is from the body (the tracker's estimate).  Adding the
                # picture offset to where the head points instead re-adds a stale offset every
                # tick until the next sighting, and the head overshoots to its stops.
                self.stop_head_gestures()
                if f.body_yaw is not None:
                    self.motion.look_at(f.body_yaw, f.body_pitch)
                else:
                    ly, lp = self.motion.look
                    self.motion.look_at(ly + f.yaw * 0.5, lp + f.pitch * 0.5)
            elif w.glimpse is not None and (self.current is None or self.current.name in GLANCE_OK):
                # a face flashed past while the head was turning: stop and look properly
                self.stop_head_gestures()
                self.motion.look_at(*w.glimpse)
                self.glimpse_until = self.t + 1.5
            elif not w.faces and self.t > self.glimpse_until:
                self.motion.look_at(*self.gaze) if self.gaze else self.motion.look_at(None)
        if self.searching is not None:
            thing, left = self.searching
            left -= dt
            found = self.find(thing)
            if found is not None:
                self.say("found_object", thing=thing)
                self.emotions.event("task_done")
                self.searching = None
            elif left <= 0:
                self.say("not_found", thing=thing)
                self.emotions.event("task_failed")
                self.searching = None
            else:
                self.searching = (thing, left)
                if not self.motion.busy() and int(left * 10) % 40 == 0:
                    self.motion.gesture("look_around")
        return self.current.name if self.current else None
