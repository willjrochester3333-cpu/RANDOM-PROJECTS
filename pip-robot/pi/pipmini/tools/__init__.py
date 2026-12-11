"""
tools - small programs for building and setting up PIP (run them on the Pi)

    python3 -m pipmini.tools.check            test each part, one at a time
    python3 -m pipmini.tools.calibrate servos  line up every servo (trim and direction)
    python3 -m pipmini.tools.calibrate imu     which way the motion sensor is mounted
    python3 -m pipmini.tools.calibrate laser   laser distance, from a few measured distances
    python3 -m pipmini.tools.calibrate light   what "dark" means in your room
    python3 -m pipmini.tools.enroll            teach PIP your voice saying "hey PIP"
    python3 -m pipmini.tools.teach NAME        show PIP a thing and tell it the name
    python3 -m pipmini.tools.mic_test          what PIP hears: level, wake word, words
    python3 -m pipmini.tools.say "Hello!"      PIP speaks

Everything they learn is saved in ~/.config/pipmini/ (calibration.json, wake templates,
taught things), never in the models folder, so updating PIP's software keeps it.
"""
