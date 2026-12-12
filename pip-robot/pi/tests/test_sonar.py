"""the ultrasonic sensor driver, on gpiozero's mock pins: it must never make anyone wait"""
import time

import pytest

pytest.importorskip("gpiozero")
from gpiozero.pins.mock import MockFactory  # noqa: E402

from pipmini.hw.devices import Sonar  # noqa: E402


def sonar_with_echo(distance_m):
    """a Sonar whose trigger is answered by an echo as long as distance_m takes (None: no echo)"""
    s = Sonar(pin_factory=MockFactory())
    off = s.trig.off

    def trig_off():
        off()
        if box["d"] is not None:
            t0 = s.factory.ticks()
            s._changed(t0, True)
            s._changed(t0 + 2 * box["d"] / Sonar.SPEED_OF_SOUND, False)
    box = {"d": distance_m}
    s.trig.off = trig_off
    return s, box


def test_unplugged_sensor_reads_none_at_once_and_says_so():
    s = Sonar(pin_factory=MockFactory())
    try:
        t = time.monotonic()
        for _ in range(5):
            assert s.read() is None
        assert time.monotonic() - t < 0.05          # never waits
        time.sleep(0.5)
        assert s.read() is None and s.pings >= 3 and s.echoes == 0
    finally:
        s.close()


def test_reads_the_distance_and_forgets_it_when_the_echoes_stop():
    s, box = sonar_with_echo(0.5)
    try:
        time.sleep(0.5)
        assert s.read() == pytest.approx(0.5, abs=0.01) and s.echoes > 0
        box["d"] = 3.0                               # beyond 2 m: nothing in range
        time.sleep(0.5)
        assert s.read() is None
        box["d"] = None                              # unplugged
        time.sleep(0.5)
        assert s.read() is None
    finally:
        s.close()
    assert not s.thread.is_alive()
