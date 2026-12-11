"""the eye on mock parts: blank pictures, darkness, and a drawn face"""
import os

import numpy as np
import pytest

from pipmini import config as C
from pipmini.behaviour.world import World
from pipmini.hw.mock import MockRobot
from pipmini.motion.controller import Motion


def make():
    from pipmini.vision import Vision
    r = MockRobot()
    m = Motion(r, model="A")
    w = World()
    return r, w, Vision(r, w, m)


def test_blank_room_sees_nothing():
    r, w, v = make()
    for k in range(30):
        v.step(k * 0.1)
    assert w.faces == [] and w.things == []


def test_lights_out_is_noticed():
    r, w, v = make()
    r.camera.meta = {"ExposureTime": 10000, "AnalogueGain": 1.0}
    r.camera.next = np.full((480, 640, 3), 120, np.uint8)
    for k in range(40):
        v.step(k * 0.1)
    bright = w.light
    r.camera.meta = {"ExposureTime": 66000, "AnalogueGain": 8.0}
    r.camera.next = np.full((480, 640, 3), 8, np.uint8)
    events = []
    for k in range(40, 120):
        v.step(k * 0.1)
        events += v.pop_events()
    assert w.light < bright and w.light < 0.1
    assert "dark" in events


@pytest.mark.skipif(not os.path.exists(os.path.join(C.MODELS, "cascades")), reason="no face finder files")
def test_finds_a_face_photo():
    skimage = pytest.importorskip("skimage.data")
    import cv2
    face = skimage.astronaut()[30:230, 150:330]                 # a real photo of a face
    img = np.full((480, 640, 3), 110, np.uint8)
    img[140:340, 230:410] = cv2.resize(face, (180, 200))[:, :, ::-1]
    r, w, v = make()
    r.camera.next = img
    for k in range(20):
        v.step(k * 0.1)
    assert w.faces, "no face found"
    assert abs(w.faces[0].yaw) < 10
