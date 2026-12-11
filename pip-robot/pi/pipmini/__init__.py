"""
pipmini - the software that runs PIP Mini on its Raspberry Pi 5.

Every part works the same way against the real robot and against the 3-D simulation
(train/pipworld.py), so the motion, vision, voice and emotion code tested in simulation is the
code the robot runs.

    hw/         drivers: servos (PCA9685), IMU (MPU-6050), ultrasonic, LED strip, laser,
                camera, microphone and speaker, plus stand-ins for tests
    motion/     leg kinematics, the walking models, poses and gestures, balance and falls
    emotion/    PIP's feelings (always cheerful underneath) and how it shows them
    voice/      wake word, speech to text, what the words mean, speech out
    vision/     faces, light and movement, laser depth, item identification
    behaviour/  what PIP decides to do next
    brain.py    ties everything together; `python3 -m pipmini` runs it
"""
import os as _os

# PIP runs several threads at once (motion, eyes, ears, brain).  Multi-threaded maths libraries
# then fight each other for the Pi's 4 cores: in tests the toy finder took 300 ms a frame that
# way and 6 ms with one maths thread.  Set before NumPy is first imported.
for _v in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    _os.environ.setdefault(_v, "1")

__version__ = "0.1.0"
