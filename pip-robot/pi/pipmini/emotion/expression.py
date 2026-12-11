"""
expression.py - how PIP shows a feeling: eye LEDs, a body gesture and the voice.

Eye colours are the moods of the renders (docs/DESIGN.md section 5); each feeling also has
its own animation, so thirteen feelings share seven colours without looking the same.
"""
import colorsys
import math
import random

COLOURS = {          # docs/DESIGN.md moods (and pi/led_test.py MOODS)
    "neutral": "#FFC10E", "happy": "#FF9A00", "curious": "#1FC8F0", "listening": "#2F6BFF",
    "scanning": "#FF2A1F", "sleepy": "#7048F0", "love": "#FF3D8B",
}

# feeling: (colour, animation, gesture, voice pitch (semitones), voice speed, interjections)
STYLE = {
    "joy":         ("happy", "sparkle", "bob", 2.0, 1.05, ["Yay!", "Hee hee!", "Hooray!"]),
    "excited":     ("happy", "spin_fast", "bounce", 4.0, 1.15, ["Wheee!", "Ooh ooh ooh!", "Woo-hoo!"]),
    "love":        ("love", "heartbeat", "hug", 1.0, 0.95, ["Aww!", "I like you!", "Hehe, that's nice."]),
    "curious":     ("curious", "spin", "head_tilt", 1.5, 1.0, ["Ooh, what's that?", "Hmm?", "Interesting!"]),
    "surprised":   ("curious", "flash", "startle", 5.0, 1.2, ["Whoa!", "Oh!", "Eep!"]),
    "proud":       ("happy", "glow", "fist_pump", 1.5, 1.0, ["I did it!", "Ta-da!", "Look at me!"]),
    "playful":     ("happy", "chase", "wiggle", 3.0, 1.1, ["Let's play!", "Catch me!", "Hehe!"]),
    "content":     ("neutral", "breathe", "idle_sway", 0.0, 1.0, ["Mm, nice.", "La la la."]),
    "sleepy":      ("sleepy", "slow_breathe", "droop", -2.0, 0.85, ["Yaaawn...", "Sleepy time soon..."]),
    "concerned":   ("love", "soft_pulse", "lean_in", -0.5, 0.92, ["Aww, are you okay?", "I'm here for you!"]),
    "embarrassed": ("love", "flush", "cover_face", 3.0, 1.1, ["Oopsie!", "Hehe, whoops!", "Silly me!"]),
    "determined":  ("happy", "pulse_fast", "fist_pump", 1.0, 1.05, ["I can do it!", "Let's try again!", "Here we go!"]),
    "listening":   ("listening", "steady_sweep", "lean_in", 0.0, 1.0, ["Yes?", "I'm listening!"]),
}


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


class Expression:
    """what to show for a feeling at a given strength and arousal"""

    def __init__(self, feeling, intensity, pad):
        colour, anim, gesture, pitch, speed, words = STYLE[feeling]
        self.feeling, self.intensity, self.pad = feeling, intensity, pad
        self.colour, self.animation, self.gesture = colour, anim, gesture
        arousal = pad[1]
        self.voice = dict(pitch=pitch + 1.5 * pad[0], speed=speed * (1.0 + 0.1 * arousal),
                          volume=0.8 + 0.2 * min(1.0, intensity))
        self.words = words
        self.anim_speed = 0.6 + 0.8 * (arousal + 1.0) / 2.0      # faster when aroused
        self.brightness = 0.35 + 0.65 * min(1.0, 0.3 + intensity)

    def interjection(self, rng=random):
        return rng.choice(self.words)

    def leds(self, t, n):
        """colours (r, g, b) 0..255 for n LEDs round the eye at time t (s)"""
        base = hex_rgb(COLOURS[self.colour])
        k = self.anim_speed
        a = self.animation
        out = []
        for i in range(n):
            ang = i / max(n, 1)
            if a in ("breathe", "slow_breathe", "soft_pulse"):
                per = {"breathe": 4.0, "slow_breathe": 7.0, "soft_pulse": 2.5}[a] / k
                b = 0.45 + 0.55 * (0.5 - 0.5 * math.cos(2 * math.pi * t / per))
            elif a in ("spin", "spin_fast", "chase", "steady_sweep"):
                rate = {"spin": 0.7, "spin_fast": 1.8, "chase": 1.2, "steady_sweep": 0.3}[a] * k
                d = (ang - t * rate) % 1.0
                b = 0.25 + 0.75 * math.exp(-((min(d, 1 - d)) / 0.12) ** 2)
                if a == "chase":
                    d2 = (ang - t * rate + 0.5) % 1.0
                    b = max(b, 0.25 + 0.75 * math.exp(-((min(d2, 1 - d2)) / 0.12) ** 2))
            elif a == "sparkle":
                b = 0.6 + 0.4 * (0.5 + 0.5 * math.sin(2 * math.pi * (t * 3.1 * k + i * 0.618 * 7)))
            elif a == "heartbeat":
                ph = (t * 1.1 * k) % 1.0
                b = 0.45 + 0.55 * max(math.exp(-((ph - 0.1) / 0.05) ** 2), 0.7 * math.exp(-((ph - 0.3) / 0.05) ** 2))
            elif a == "flash":
                b = 1.0 if (t * 6.0) % 1.0 < 0.5 else 0.4
            elif a == "glow":
                b = 0.8 + 0.2 * math.sin(2 * math.pi * t * 0.5)
            elif a == "pulse_fast":
                b = 0.5 + 0.5 * (0.5 - 0.5 * math.cos(2 * math.pi * t * 1.6 * k))
            elif a == "flush":                      # pink rising from the bottom of the ring
                fill = min(1.0, (t * 1.5) % 3.0)
                b = 1.0 if (0.5 - 0.5 * math.cos(2 * math.pi * ang)) < fill else 0.3
            else:
                b = 1.0
            b *= self.brightness
            out.append(tuple(int(round(c * b)) for c in base))
        return out


def rainbow(t, n):
    """party eyes, for dancing"""
    return [tuple(int(255 * c) for c in colorsys.hsv_to_rgb((i / n + t / 3) % 1.0, 1, 1)) for i in range(n)]
