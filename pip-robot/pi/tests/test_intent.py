"""what PIP understands from the words the speech recogniser gives it"""
import pytest

from pipmini.voice.intent import Understander

CASES = [
    ("walk forward", "walk_forward", {}),
    ("stop", "stop", {}),
    ("please stop now", "stop", {}),
    ("sit down", "sit_down", {}),
    ("stand up", "stand_up", {}),
    ("go to sleep", "go_to_sleep", {}),
    ("dance for me", "dance", {}),
    ("what do you see", "what_do_you_see", {}),
    ("find the ball", "find_object", {"object": "ball"}),
    ("turn left", "turn_left", {}),
    ("how are you", "how_are_you", {}),
    ("my name is sam", "introduce", {"person": "Sam"}),
    ("what is this", "what_is_this", {}),
    ("come here", "come_here", {}),
    ("wake up", "wake_up", {}),
    ("tell me a joke", "tell_joke", {}),
]


@pytest.fixture(scope="module", params=["learned", "rules"])
def und(request):
    u = Understander(model=request.param)
    if request.param == "learned" and u.kind != "learned":
        pytest.skip("models/intent.npz not found")
    return u


@pytest.mark.parametrize("text,intent,slots", CASES)
def test_commands(und, text, intent, slots):
    got, got_slots, conf = und(text)
    if und.kind == "rules" and intent in ("introduce", "tell_joke", "what_is_this", "how_are_you"):
        pytest.skip("the keyword rules only cover body commands")
    assert got == intent
    for k, v in slots.items():
        assert got_slots.get(k) == v


def test_empty_is_unknown(und):
    assert und("")[0] == "unknown"
