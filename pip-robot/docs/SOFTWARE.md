# PIP Mini: software

Everything PIP does runs on its Raspberry Pi 5, with no internet: walking, sitting, balance and
fall warnings, seeing faces and toys, judging distance with the laser, hearing "hey PIP",
understanding commands, talking, and a cheerful emotional life.

Each job has two or more models.  They were made the way NVIDIA Isaac Sim is used: in
simulation, by trial and error.  Simulated PIPs fell over thousands of times in a physics
engine (MuJoCo), the eye looked at thousands of rendered rooms, and the ears heard thousands
of synthetic voices in simulated rooms.  Every simulated PIP is a little different (servo
strength, horn angles, delays, floor grip, a floor that isn't quite level), so what works there
should survive the differences of a real build.  Then the whole brain was run on a simulated
PIP in simulated rooms, and the bugs that showed were fixed.

The numbers below are honest simulation results.  The real robot will differ.  Section 7 says
what to check first.

| | |
|---|---|
| Code for the robot | [`pi/pipmini/`](../pi/pipmini/) (Python, NumPy; no GPU) |
| Trained models | [`pi/models/`](../pi/models/): each has a `.json` model card with its test results |
| Installer | [`pi/install.sh`](../pi/install.sh) |
| Set-up tools | [`pi/pipmini/tools/`](../pi/pipmini/tools/) |
| Tests on any computer | [`pi/tests/`](../pi/tests/): 82 checks on stand-in parts (4 are skipped on purpose: the backup keyword rules only cover body commands) |
| Simulators and trainers | [`train/`](../train/): run these on a PC, not the Pi |

## 1. What PIP does

The brain ([`brain.py`](../pi/pipmini/brain.py)) runs 10 times a second.  It reads the senses,
updates PIP's feelings and picks the behaviour that matters most right now:

| Behaviour | When | What PIP does |
|---|---|---|
| fallen | it fell | tucks its chin, goes limp, asks to be stood up, thanks you after |
| obstacle | it's walking forward and something is within 20 cm of its chest | stops (even in the middle of a command), backs off a little, and turns until there is 40 cm of room ahead.  If you'd said "come here", it's probably your legs: PIP just stops and says "Here I am!" |
| command | you said "hey PIP" and something | walks, turns, sits, dances, answers, finds a toy, learns a name ...  After "sit down" it stays sitting for a minute (after "stop", staying put for 20 s) unless you tell it to move |
| greet | a face it hasn't greeted | waves and says hello (once per person) |
| comfort | you sound sad | leans in, says something kind |
| play | it sees a toy | bounces, looks at it, walks over |
| dance | you asked, or music | dances with rainbow eyes |
| explore | nothing else to do, curious | scans the room high then low, wanders watching the floor |
| seek | lonely (nobody for a while) | looks round and calls out |
| sleep | dark, tired, or told to | sits down, droops, dim eyes |
| idle | otherwise | small gestures, glances up for grown-ups' faces |

Under every behaviour the head follows the nearest face.

**Feelings** ([`emotion/core.py`](../pi/pipmini/emotion/core.py)): 13 of them: joy, excited,
love, curious, surprised, proud, playful, content, sleepy, concerned, embarrassed, determined
and listening.  Every one of them is a pleasant or kind one.  PIP has no anger, fear or sadness.
- **Events** (32 kinds: a face, being praised, being scolded, falling, the dark ...) bump the
  feelings.
- **Bad things are reframed cheerfully.**  Being scolded becomes "embarrassed, determined to do
  better".  A fall becomes "surprised, then determined".
- **The rest:**
  - feelings fade, each at its own speed;
  - repeated events wear off (habituation);
  - people PIP has met become friends and get extra love;
  - drives (energy, company, play, novelty) slowly empty and nudge the feelings;
  - a slow mood sits underneath.
- **Always happy underneath:** overall pleasure never drops below 0.25 (on a −1 to 1 scale),
  and the mood always drifts back to cheerful.

PIP shows the strongest feeling in its eye LEDs (colour, brightness and pattern), its voice
(pitch, speed, a happy chirp now and then) and its gestures.  The numbers that shape all this
were tuned by CMA-ES over simulated days (see section 5).

## 2. Install on the Pi

You need Raspberry Pi OS 64-bit (Lite is fine; set up as in the earlier copy-paste steps), the
USB sound card plugged in, and the internet once, for the install.

```bash
sudo apt install -y git
```

```bash
git clone --depth 1 -b claude/funny-tesla-vlfkab https://github.com/willjrochester3333-cpu/RANDOM-PROJECTS.git
```

```bash
cd RANDOM-PROJECTS/pip-robot/pi && bash install.sh
```

(`--depth 1` fetches just the latest files, about 60 MB, not the whole history.)  The install
takes about 10 minutes.  It:
- installs the system packages;
- turns on I²C and SPI;
- makes a Python environment in `~/pip-venv`;
- downloads about 60 MB of models and checks each against the file tested here.

Options:
- `bash install.sh --service` also starts PIP by itself whenever the Pi switches on.
- `bash install.sh --extras` adds bigger optional models: the Piper voice, which sounds more
  natural than eSpeak, and Whisper speech recognition.
- `bash install.sh --screen` switches on the little screen's I²C bus (reboot afterwards).
- The options can go together: `bash install.sh --service --screen`.
- Run it as your normal user, not with `sudo`.  If a download fails, PIP still runs (Vosk falls
  back to PocketSphinx, Piper to eSpeak); run the installer again later to fetch it.

Then, in every new terminal:

```bash
source ~/pip-venv/bin/activate && cd ~/RANDOM-PROJECTS/pip-robot/pi
```

## 3. First-time set-up (about 30 minutes)

Do these once, in this order, with PIP built and powered.  Everything they learn is saved in
`~/.config/pipmini/`, so updating the software keeps it.

1. **Check each part.**  It moves each servo a little, reads the IMU and sonar, lights the
   LEDs, pulses the laser, takes a picture, records and plays sound:
   ```bash
   python3 -m pipmini.tools.check
   ```
   Not fitted everything yet?  Leave parts out, e.g. `python3 -m pipmini.tools.check --skip sonar`,
   or test just one, e.g. `python3 -m pipmini.tools.check leds`.  Ctrl+C stops any tool at
   any point; the servos go limp and the LEDs and laser go off.
2. **Line up the servos.**  For each joint you nudge a trim until the part sits as in the
   horn-angle pictures in [WIRING.md](WIRING.md), and check it moves the right way (the tool
   says which way is right, e.g. "the foot swings BACK"):
   ```bash
   python3 -m pipmini.tools.calibrate servos
   ```
3. **The motion sensor.**  Stand PIP upright, then lay it on its back:
   ```bash
   python3 -m pipmini.tools.calibrate imu
   ```
4. **The laser.**  Point PIP at a wall at a few measured distances.  This matters: without it,
   distances were off by 30% in the tests; with it, by about 1%.
   ```bash
   python3 -m pipmini.tools.calibrate laser
   ```
5. **What "dark" means in your room.**  Lights on, then off:
   ```bash
   python3 -m pipmini.tools.calibrate light
   ```
6. **Your voice saying "hey PIP"** (5 times).  This adds wake-word model B, tuned to you:
   ```bash
   python3 -m pipmini.tools.enroll
   ```
7. **Optional: teach PIP a name.**  Hold a thing in front of its eye:
   ```bash
   python3 -m pipmini.tools.teach "blue dino"
   ```

Handy checks: `python3 -m pipmini.tools.mic_test` shows what PIP hears, and
`python3 -m pipmini.tools.say "Hello!" --feeling joy` makes it talk.

**Is the Pi fast enough?**  `python3 -m pipmini.tools.speed` times every model against how often
PIP runs it, and says ok, tight or too slow for each.  On the computer used here (no Pi), all
the always-on parts together used about a quarter of one core: faces 25 ms a picture, toys
3 ms, the wake word 3 ms per 80 ms of sound, balance and walking 0.2 ms, and a command was
understood 0.23 s after it ended.  A Pi 5 is perhaps 2 to 3 times slower per core, which still
leaves plenty of room.  If faces come out too slow, PIP can look for them less often:
`FACE_EVERY` in `pipmini/vision/__init__.py` (0.15 s now).

## 4. Run PIP

```bash
python3 -m pipmini
```

- **Start it lying down or held**, on the floor (it wanders about, and nothing tells it where
  a table ends).  The servos are limp until PIP starts, then wake one at a time, legs first,
  over about a second, so they don't all lurch at once and pull the battery down.
- **Stop it** with Ctrl+C.  With `--service`, use `sudo systemctl stop pip`, and see the log
  with `journalctl -u pip -f`.  When PIP stops, its servos go limp, so hold it or lay it down.
- **Options:**
  - `--no-vision` or `--no-ears` switch off the camera or the microphone;
  - `--voice espeak`, `--voice piper` or `--voice chirps` pick the voice;
  - `--walk B` walks with the learned network on top of the step pattern (see section 5: it
    walks faster and falls less, and did as well as A inside the whole brain in simulation, but
    it wanders more.  Try it if A is too slow or too wobbly on your PIP);
  - `--asr sphinx` or `--asr vosk` pick the speech recogniser.  By default PIP uses Vosk when
    the installer could fetch it (it usually understands real voices better, but it could not be
    tested here), and otherwise PocketSphinx, the one tested in simulation.  If PIP mishears a
    lot, try the other one;
  - `--seconds 60` stops after a minute.
- **On a laptop with no robot**, `--robot mock` runs the whole brain on stand-in parts.

Things to say after "hey PIP":
- walk forward (or "walk forward five steps"), turn left, turn right, come here, stop;
- sit down, stand up, go to sleep, wake up, dance, wave, follow me;
- what can you see, what is this, this is a ..., find the ball;
- how far is that, how are you, what's your name, my name is ..., tell me a joke;
- you're a good boy, I'm sad.

## 5. The models: how each was made and how well it did

"Unseen" means tested on things the model never trained on: new simulated robots, new rooms,
new voices.  "Full randomisation" means the largest build differences, which are a bit harsher
than a careful build should be.

### Moving

| Job | Models | Made by | Result in simulation | Used |
|---|---|---|---|---|
| **Walking** | **A**: a step pattern (17 numbers) with IMU balance feedback | CMA-ES: 80 rounds of 16 tries on randomised robots ([`tune_gait.py`](../train/tune_gait.py)) | walks 1.8 to 3.9 cm/s when asked for 2 to 6 (1.7 to 2.9 at full randomisation), and barely turns (0.1 rad/s when asked for 0.3); stays up 83% of 10 s tries at full randomisation, 41% while also waving its arms and head about wildly (61% with the half-size arm and nod gestures PIP now uses while it walks).  Because it turns so slowly, "turn left" now turns until the gyro says PIP has turned 60° | **yes** |
| | **B**: A plus a neural network's corrections | PPO reinforcement learning, 128 robots at once ([`train_walk_ppo.py`](../train/train_walk_ppo.py)): 30 M steps on steady commands, then 18 M more on lively ones (walking backwards, commands that change every 0.2 to 1.2 s, steering while walking), at full randomisation.  This is a copy from part-way: the finished run (29 M lively steps) tested worse | on the same unseen robots as A, at full randomisation: stays up **97%** of 10 s tries (A: 83%), and **83%** while waving its arms and head about wildly (A: 41%); walks 3.3 to 6.6 cm/s when asked for 2 to 6 (A: 1.7 to 2.9) and turns 0.41 rad/s left and 0.31 right when asked for 0.3 (A: 0.09 and 0.15), so it does what it's told far better than A, if a little too keenly.  Left to itself it drifts left (up to 9° a second) when told to walk straight, so while it walks straight the controller holds the gyro heading: over 8 s it then turned 1 to 6° instead of 8 to 41°.  It shuffles about 1.2 cm/s when told to march on the spot ([`walk_test.json`](../pi/models/walk_test.json)).  **In the whole brain**, with the heading hold: greet 3/3, commands 9/12 (none done wrongly), toy 3/3, lights 3/3, shove 3/3, quiet 3/3, wall 3/3, but it wandered up to 30 cm during the command tests (A: 15) ([`brain_test_walkB.json`](../pi/models/brain_test_walkB.json)).  The first version, trained on steady commands only, lost every toy (toy 0/3) and fell more after shoves (shove 1/3) | option: `--walk B` |
| **Sitting** | **1**: a fixed sitting pose | CMA-ES over joint angles ([`tune_poses.py`](../train/tune_poses.py)) | stays up 50% at full randomisation (the hand-written pose: 0%) | no |
| | **2**: a crouch with the balance loop still running | trial of 24 depths, head poses and speeds | stays up **95%** (standing still: 97%); 100% at milder randomisation | **yes** |
| **Fall warning** | **A**: a hand-set lean and tip-rate rule | | caught 118 of 118 falls, 5.4 false alarms an hour | backup |
| | **B**: logistic regression on 0.24 s of IMU readings | 384 randomised robots shoved gently to hard ([`train_fall_detector.py`](../train/train_fall_detector.py)) | caught 118 of 118, 0.3 s before the floor, **1.4 false alarms an hour** | **yes** |

Getting up after a fall is not possible with 9 g servos (see the physics report), so PIP tucks
its chin, goes limp to save its gears, and asks to be stood up.

### Seeing

| Job | Models | Made by | Result in simulation | Used |
|---|---|---|---|---|
| **Faces** | **A**: OpenCV Haar finder | settings tuned on real face photos (LFW) placed in rendered rooms ([`test_faces.py`](../train/test_faces.py)) | 55% of faces found per picture (31% of small, far ones), 0.01 false per picture, 15 ms | **yes** |
| | **B**: OpenCV LBP finder | the same | 33%, 0.003 false, 32 ms | backup |
| | + far look, glimpse check, tracker, people memory | whole-brain tests | a face 0.45 to 1.45 m up, 0.8 to 1.4 m away: found and greeted once in 11 of 11 runs | **yes** |
| **Toys and things** | **A**: colour blobs | 80 random settings tried on rendered rooms | 26% found, 3.7 false per picture | backup |
| | **B**: a small neural detector (CenterNet-style) for 10 kinds of thing | trained on 24,000 rendered pictures of randomised rooms ([`train_objects.py`](../train/train_objects.py)) | 48% found per picture (ball 59%, duck 70%, car 58%, book 6%), 0.22 false per picture; with the two-sightings rule, a toy is reported once it is seen twice | **yes** |
| | **TeachMe A**: names you teach it, by likeness to the views you showed | | rendered rooms, unseen: right name in 22% of sightings, another taught name in 5%, an untaught thing named in 5% | backup |
| | **TeachMe B**: the same views, judged by a learned "same thing?" model (colours with the background left out, the detector's features and the kind of thing it thinks it is) | logistic regression on 80 rendered rooms with two of every kind of thing in random colours; you hold each thing up for 3 views ([`tune_teachme.py`](../train/tune_teachme.py)) | unseen rooms: right name in **25%** of sightings (so within a second or two of looking), **never** another taught name, an untaught thing named in 4% (7% for the same kind in other colours), before the two-sightings rule | **yes** |
| **Movement** | **A**: frame difference | rendered videos with auto-exposure ([`test_scene.py`](../train/test_scene.py)) | fine while PIP is still (90 to 100% of frames right); while its head moves it either sees movement everywhere or, told to ignore it, misses a rolling toy | backup |
| | **B**: background model that cancels PIP's own movement | the same | right on 88 to 100% of frames, in all 5 situations | **yes** |
| **Lights off** | camera brightness, exposure and gain | the same | noticed 3 of 3 times, no false alarms | **yes** |
| **Distance** | **A**: laser on/off pair, nominal numbers | rays traced in rendered rooms with crooked lasers ([`test_depth.py`](../train/test_depth.py)) | off by 30% (the mount angle matters) | no |
| | **A+cal**: the same, calibrated | the same | median error 1%; 90% within 5 to 6% standing, but 38% when walking | when still |
| | **B**: laser off/on/off triple, calibrated | the same | median 1%; 90% within 5 to 7% even when walking | **yes** |
| | **C**: laser plus ultrasonic | the same | obstacles within 25 cm: caught 18 of 18, no false alarms | **yes** |

### Hearing and talking

| Job | Models | Made by | Result in simulation | Used |
|---|---|---|---|---|
| **Wake word "hey PIP"** | **A**: openWakeWord's speech features (pre-trained on real speech) plus a small head PIP learned | 1000 "hey PIP"s and 1800 other sounds by synthetic voices in simulated rooms, plus a copy of each with the voice made higher or deeper, so it copes with voices unlike the ones it heard ([`train_wakeword_head.py`](../train/train_wakeword_head.py)) | unseen voices: 71% caught on its own | **yes** |
| | **A + D**: A, with PocketSphinx keyword spotting as a second opinion | the rule was picked on training voices ([`test_wakeword_combo.py`](../train/test_wakeword_combo.py)) | unseen voices: **90% caught** (194 tries; the first head, trained on fewer clips and without the changed-voice copies, caught 84%) | **yes** |
| | **B**: your own voice (5 recordings, `enroll`) | dynamic time warping on the same features | 64% caught | after `enroll` |
| | **C**: a small network from scratch | synthetic voices only | 2% on unseen voices: it only knows the voices it trained on | last resort |
| **Words** | **A**: PocketSphinx with PIP's grammar | tested on 150 unseen synthetic voices in rooms ([`test_voice.py`](../train/test_voice.py)) | end of speech found 100%; exact words 78%; meaning right 88%; body commands right 91% | **yes** |
| | **A's check**: is the answer really what was said? The grammar's match is compared with a free decode of the same sound as any speech sounds | the limit was picked on 300 utterances by training voices, costing a wrong movement 3, a wrong answer 1, asking again 1 ([`tune_asr_check.py`](../train/tune_asr_check.py)) | 200 utterances by unseen voices: of the commands PIP acts on, **92% are right** (82% without the check); wrong movements halve (8 to 4); 71% of mishearings become "say that again?", but so do 21% of commands it heard right | **yes** |
| | **B**: Vosk small English; **C**: faster-whisper | | could not be downloaded here: try them on the Pi with `mic_test --asr vosk` | B if installed |
| **Meaning** | a learned classifier over words and letter patterns, plus keyword rules | 32,400 generated phrasings with simulated recognition slips ([`train_intent.py`](../train/train_intent.py)) | unseen phrasings with slips: 80% right (rules alone: 60%); chat never mistaken for a movement command | **yes** |
| **Voice** | Piper (natural, optional), eSpeak (clear, robotic), chirps (duck noises) | | eSpeak renders a sentence in about 10 ms | best available |

The wake-word rates come from dense tests: 30 minutes of recordings packed with sound-alike
words ("hey Pete", "happy", "hey pip pip") and sentences.  There PIP woke by mistake 58 times
an hour (the first head: 42).  In 30 minutes of nonstop everyday chatter it woke by mistake 16
times an hour (the first head: 14), and for 160 everyday sentences said one at a time, never.
After a false wake PIP only listens for a few seconds, and asks "say that again?" at most once
every 30 s.  Real voices differ from synthetic ones: run `enroll` (model B) and check with
`mic_test`.

### Feeling

| Job | Made by | Result |
|---|---|---|
| **Emotions** | CMA-ES tuned 11 numbers over 6 kinds of simulated day: family, lonely, rough, play, bedtime and sad owner ([`tune_emotions.py`](../train/tune_emotions.py)) | mean pleasure 0.55 to 0.72 (on a −1 to 1 scale), never below 0.44; feelings change 0.04 to 2.6 times a minute, with no flicker.  A test of 30 minutes of mostly bad events never went below the floor of 0.25. |

## 6. The whole brain in simulation

[`train/test_brain.py`](../train/test_brain.py) runs the real brain on a simulated PIP: real
motion code, vision, ears, voice, feelings and behaviours.  The body is physics-simulated, the
camera renders the room, the microphone hears synthetic voices, and the speaker's sound leaks
back into the microphone.  Each scenario is scored:

| Scenario | Pass if | Before fixes | After fixes |
|---|---|---|---|
| greet | someone 0.8 to 1.5 m away (head 0.45 to 1.45 m up): PIP notices and says hello once | 1/3 | **3/3** |
| command | "hey PIP" + one of 12 commands: understood and done | 6/12 | **8/12** |
| toy | a toy 35 to 70 cm away: PIP notices it and goes closer | 1/3 | **3/3** |
| lights | lights off: PIP notices and goes to sleep | 3/3 | **3/3** |
| shove | a hard push: stays up, or falls safely, asks for help and thanks you | 2/3 | **3/3** |
| quiet | 40 s alone: never wakes itself with its own voice | 3/3 | **3/3** |
| wall | "walk forward ten steps" half a metre from a wall: PIP stops at least 6 cm short (it got no closer than 13 cm), backs off and turns away | 0/3 (never noticed the wall; it stopped 9 cm short only because its ten steps ran out) | **3/3** |

Across every run, pleasure never fell below 0.44 (floor 0.25), and PIP was happy
(above 0.3) 100% of the time.  On 8 more rooms each, greet passed 8/8 and toy 8/8, and on
8 more walls, wall passed 8/8 (closest 15 to 19 cm).

A wider run in 4 new rooms of each kind (16 commands), after the last fixes: greet 4/4,
lights 4/4, shove 4/4, quiet 4/4, wall 4/4, toy 3/4 (the toy finder didn't see a block often
enough while PIP looked straight at it, so PIP decided it wasn't a toy) and commands 10/16.
One command there was acted on wrongly: "turn right" was heard as "come on", so PIP walked
forward instead.  The same run before the last fixes had found the two bugs below about
sitting and being stood back up (shove 2/4, and "sit down" undone by a toy).

Walking model B (`--walk B`) in the same wider run: greet 4/4, toy 4/4, shove 4/4, quiet 4/4,
wall 4/4, lights 3/4 and commands 6/16.  Every command it failed, it failed in the hearing
(4 missed "hey PIP"s and 6 mishearings, one acted on wrongly: "turn right" heard as "come
here"), not in the walking, so that difference from A is mostly chance.  The lights miss may
not be: light is only judged while PIP is still, and B fidgets more when it stands.

The four commands that failed: twice "hey PIP" wasn't heard ("how are you", "tell me a
joke"), and twice PIP had heard right ("sit down", "turn left") but its check wasn't sure,
so it asked "say that again?".  In the test nobody says it again.  PIP never did the wrong
thing.  Which commands fail changes from room to room (an earlier run missed "can you
dance" instead of "turn left"), so think of it as about 2 in 3 commands working first time,
and nearly all of the rest asking again rather than doing the wrong thing.  All results, run by run: [`brain_test.json`](../pi/models/brain_test.json).

**Bugs the simulation found, all fixed:**
- **Sitting toppled PIP over.**  A fixed pose has no balance feedback, so sitting is now a
  balanced crouch.
- **Upside down read as upright.**  The tilt maths is fixed.
- **Following a face while waving ran the head into its end stops**, once tipping PIP over.
  The head now aims at where the face is from the body, and the head and neck together can't
  tilt far enough to tip it.
- **The same friend got greeted 5 times** as the head turned.  Faces are now tracked in body
  directions, and PIP remembers people.
- **Faces only glimpsed while the head swept past were missed.**  PIP now stops to look.
- **Toys on the floor nearby were below the camera's view.**  PIP now scans low too, and
  walks watching the floor.
- **A glance at a dark corner sent PIP to sleep**, and lights flickered "off" while it moved.
  Light is now judged over a few seconds, and only while still.
- **PIP played with floor tiles and lost real toys.**  The toy finder often calls one toy by
  different toy names from frame to frame (teddy, car, ball), so the two-sightings rule never
  agreed; a checked floor fooled it from one angle; and one missed frame ended a game.  Toy
  sightings are now matched by place, named by vote, kept fixed to the room with the gyro and
  remembered for 2 s.  A "toy" that isn't seen again when PIP looks straight at it is not a toy,
  and that spot is ignored for 30 s.
- **The head turned twice as far as it should** when PIP aimed at a toy while a look-around was
  still playing.  Head sweeps now stop before the head is aimed.
- **Saying hello was cut off after a tenth of a second** by whatever else PIP wanted to do.
- **A false face sighting interrupted a game; PIP started it again with a bounce mid-walk and
  fell.**  It now goes back to the same toy quietly, and arm and nod gestures are half as big
  while it walks (on the walking test that took PIPs still up from 34% to 61%).
- **Misheard commands were acted on** ("you're a good boy" came out as "you're annoying").  Each
  answer from the speech recogniser is now checked, and PIP asks again when it doesn't fit.
- **The first walking network learned to stand still** (a close speed match was all it was paid
  for, and walking slowly earned nothing).  It was retrained with pay for progress towards the
  asked speed and turn.  On its own it then walked better than the step pattern, but inside the
  whole brain it drifted, fell more and lost toys: it had never practised walking backwards, or
  commands that change several times a second, as the behaviours give.  Retrained on those, and
  with the gyro holding its heading when it walks straight, it now does as well as the step
  pattern in the whole brain.  The step pattern stays the default: it is simpler, and the most
  tested (section 5).
- **"Turn left" hardly turned** (the step pattern turns slowly: 15° instead of 60°).  Turns are
  now measured with the gyro: PIP keeps turning until it has turned far enough.
- **Repeated maths was 50× slower than it should be** under load (thread oversubscription).
  This is fixed.
- **"Walk forward ten steps" could walk PIP into a wall.**  The ultrasonic sensor was read
  only once a second, the obstacle reflex only fired under 12 cm, and a spoken command
  outranked it.  The sensor is now read every frame and the reflex outranks commands: at
  20 cm PIP stops, backs off a little and turns until it has 40 cm of room for 0.4 s (one
  missed echo reads as "far", so a single reading isn't trusted).  In 11 rooms it never got
  closer to the wall than 13 cm.
- **A wave while looking at someone put the head twice as far up** (44° instead of 22°), and
  once tipped PIP over backwards.  A gesture now starts from the pose without the head's aim.
- **The test itself had a bug**: the simulated room's walls and furniture weren't in place
  until the first picture was taken, so its "is the way clear?" checks always said yes.  One
  run started PIP inside a cabinet; another put the person behind a tall one, where no robot
  could see them.  The room is now built at once, and test people only stand where they could
  really stand and be seen.

- **PIP sat down when told, then got up 1.7 s later to play with a toy it saw.**  Now, after
  "sit down" (for a minute) or "stop" (20 s), nothing but you gets it moving again.
- **After being stood back up from a fall, PIP thought it was still being held, for good.**
  Its "put down" check needed the accelerometer within 0.08 g of 1 g for 0.8 s in a row, and
  just standing there wobbles it by up to 0.18 g.  It now smooths the accelerometer over 0.3 s
  and checks the gyro is calm.  (The simulator also had a bug here: a hand holding PIP still
  made its accelerometer read free fall.)

**Still a limit:** the ultrasonic sensor sits at chest height and its beam misses things lower
than about 10 cm in front of PIP's feet, such as slippers and cables (the camera finds toys,
but not other low clutter).  PIP may bump into those; if it falls, it asks to be picked up.

## 7. What to check first on the real robot

**Keep PIP on the floor.**  It wanders about by itself and has no sensor that looks down for
an edge, so on a table it would walk off.

The simulation can't promise these.  Check them in this order:
1. **Servo directions and trims** (`calibrate servos`): a reversed servo will make it fall at
   once.
2. **Standing balance.**  Run PIP standing for a minute, held loosely over a soft surface.  If
   it rocks, the balance gains in `models/gait.json` (`k_pitch`, `k_roll`) may need lowering.
3. **Walking:** start with "walk forward" on a flat, grippy floor (a rug), with a hand ready.
4. **The wake word in your voice.**  Run `enroll`, then `mic_test` and say "hey PIP" 10 times.
5. **Faces in your light.**  Real faces are 3-D and better lit than the pasted photos in the
   simulation, so expect them to be found more often.
6. **The laser:** run `calibrate laser`, and never look into it.

### If something doesn't work

Start with `python3 -m pipmini.tools.check`: it names each part that didn't open and why.  PIP
still runs with a part missing (a stand-in takes its place), so a part that fails quietly shows
up here.

| Problem | Try |
|---|---|
| **servo board or motion sensor "not found"** | `sudo apt install -y i2c-tools`, then `i2cdetect -y 1`: you should see **40** (servo board; a **70** is the servo board too) and **68** (motion sensor; "Remote I/O error" means it didn't answer).  Nothing at all: SDA and SCL swapped or loose (pins 3 and 5), or I²C off (`sudo raspi-config nonint do_i2c 0`, reboot).  **69** instead of 68 is fine too (the sensor's AD0 pin is high): PIP looks there as well. |
| **servos twitch, PIP collapses, or the Pi restarts when it moves** | power: a flat battery, or the servo supply too weak.  The servo supply's ground must be joined to the Pi's.  Try `check servos` on a full battery. |
| **a joint moves the wrong way or PIP falls at once** | `calibrate servos` again; each joint must move the way the tool says. |
| **no camera** | `rpicam-hello --list-cameras` should list your camera (ov5647; imx219 for a Camera Module 2).  If not, re-seat the ribbon at both ends, contacts the right way round (the Pi 5 needs the 22-to-15-pin cable). |
| **camera: "Pipeline handler in use by another process"** | another PIP program still has the camera: an earlier `check` or `pipmini` left running in another terminal, or the `pip` service.  Stop them with `pkill -f pipmini` (and `sudo systemctl stop pip` if you installed the service), then try again.  Still busy: `sudo reboot`. |
| **ultrasonic: "no echo at all"** | VCC to 3.3 V (pin 17), GND (pin 20), Trig to GPIO 23 (pin 16), Echo to GPIO 24 (pin 18), as in [WIRING.md](WIRING.md) section 3.  It must be the 3.3 V-tolerant HC-SR04: a plain one needs 5 V, and its Echo would then put 5 V into the Pi.  Until it is fitted, use `check --skip sonar`; PIP runs without it but has no obstacle reflex, so watch it. |
| **no sound, or PIP can't hear** | `aplay -l` and `arecord -l` should list the USB sound card.  Plug it in and run `bash install.sh` again, which makes it the default.  Test: `arecord -d 3 t.wav && aplay t.wav`. |
| **PIP doesn't wake to "hey PIP"** | run `mic_test` and watch the level as you talk; run `enroll` (your own voice helps the most); come closer; a TV or music nearby makes it harder. |
| **PIP keeps waking when nobody said "hey PIP"** | after a false wake it listens for a few seconds and asks at most once in 30 s; if it happens a lot, raise the head's `threshold` in `models/wakeword_head.json` (`stream_rule`) from 0.97 to 0.99. |
| **eye LEDs dark or the wrong colours** | the LED test in [`pi/README.md`](../pi/README.md): grounds joined, SPI on, data on pin 19. |
| **"MISSING" in `tools.speed`, or too slow** | rerun `bash install.sh`; the speed check names the slow part. |
| **PIP falls when walking** | a grippy floor (a rug), a full battery, then check the trims again.  Start with short walks: "walk forward two steps". |

## 8. Retraining on a PC

```bash
pip install mujoco torch cma scikit-learn scikit-image opencv-python-headless onnxruntime pocketsphinx
```

Run from `train/`.  Each one writes its model and card to `pi/models/`:

| Script | What | Time on 4 CPU cores |
|---|---|---|
| `tune_gait.py` | walking model A | |
| `train_walk_ppo.py --minutes 100`, then `train_walk_ppo.py --commands lively --init ../pi/models/walk_policy.npz --start-scale 1.0 --minutes 60` | walking model B, then its retraining on lively commands | 100 + 60 min |
| `test_walk.py` | A against B | 2 min |
| `tune_poses.py` | sitting | 3 min |
| `train_fall_detector.py` | fall warning | 1 min |
| `train_objects.py` | toy detector | 30 min |
| `test_faces.py`, `test_scene.py`, `test_depth.py` | vision checks | |
| `train_wakeword_head.py`, then `test_wakeword_combo.py` | wake word | 10 min |
| `train_intent.py`, `test_voice.py` | understanding | |
| `tune_asr_check.py` | when to ask "say that again?" | 15 min |
| `tune_teachme.py` | names you teach it | 4 min |
| `tune_emotions.py` | feelings | |
| `test_brain.py --runs 3 --jobs 4` | everything together | 3 min (15 to 25 with one job) |

The ones with no time listed take from a few minutes to about half an hour.

The voices need `espeak-ng` (and optionally `mbrola` voices), and rendering needs EGL
(`MUJOCO_GL=egl`).

## 9. Licences of what PIP uses

See [`NOTICE.md`](../NOTICE.md).  In short:
- **openWakeWord:** the code is Apache-2.0, and its feature models are CC BY-NC-SA 4.0, so keep
  PIP non-commercial.  They are downloaded by the installer, not kept in this repository.
- **OpenCV's face finders:** Apache-2.0 / BSD, from the `opencv-data` package.
- **PocketSphinx and its English model:** BSD.
- **Vosk:** Apache-2.0.
- **The LFW face photos** used only in simulation: from scikit-image's test data.
