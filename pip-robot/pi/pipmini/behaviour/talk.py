"""
talk.py - what PIP says.  Cheerful, short, and a little bit duck.

Replies are picked from templates for each intent and coloured by the current feeling.  For
open chat, voice/chat.py can ask a small local language model instead, with PIP's personality
and current feeling in its instructions.
"""
import random
import time

NAME = "PIP"

REPLIES = {
    "greeting": ["Hello{name}! I'm so happy to see you!", "Hi hi{name}! Quack!", "Hey{name}! Yay, it's you!"],
    "goodbye": ["Bye bye{name}! Come back soon!", "See you later{name}! I'll miss you!", "Bye! Have a lovely day!"],
    "how_are_you": ["I'm feeling {feeling}! Thanks for asking!", "Super duper {feeling}! How are you?",
                    "I'm {feeling}, and even better now you're here!"],
    "name": ["I'm PIP! A little robot duck who loves making friends!", "My name's PIP! Quack quack!"],
    "praise": ["Aww, thank you! You're the best!", "Hehe, that makes me so happy!", "Yay! I did good!"],
    "scold": ["Oopsie! Sorry! I'll do better!", "Whoops, my mistake! Still friends?", "Sorry sorry! I'm learning!"],
    "thanks": ["You're welcome!", "Any time, friend!", "Happy to help!"],
    "walk_forward": ["Here I go!", "Walking walking walking!", "Off I waddle!"],
    "walk_backward": ["Beep beep, backing up!", "Reversing, carefully!"],
    "turn_left": ["Turning left!", "Left we go!"],
    "turn_right": ["Turning right!", "Right we go!"],
    "stop": ["Stopping!", "Okay, I'll stay here!", "Freeze! Hehe."],
    "come_here": ["Coming!", "On my way to you!"],
    "arrived": ["Here I am!", "Made it! Hi!", "Ta-da! Here I am!"],
    "follow_me": ["I'll follow you! Not too fast!", "Lead the way!"],
    "sit_down": ["Sitting down!", "Time for a little sit."],
    "stand_up": ["Up I get!", "Standing tall!"],
    "dance": ["Dance party!", "Let's boogie!", "Watch my moves!"],
    "wave": ["Hello hello!", "*waves*"],
    "look_at_me": ["I see you!", "Looking at you!"],
    "nod": ["Yes yes!"],
    "shake_head": ["Nope nope!"],
    "what_do_you_see": ["I can see {seen}!", "Ooh, I see {seen}!"],
    "what_is_this": ["I think that's {thing}!", "Is it {thing}? I think it's {thing}!"],
    "what_is_this_unknown": ["Hmm, I don't know that one yet! You can teach me: say 'this is a' and its name!"],
    "learn_object": ["A {thing}! I'll remember that!", "Ooh, a {thing}! Got it!"],
    "find_object": ["I'll look for the {thing}!", "Searching for the {thing}!"],
    "found_object": ["Found the {thing}!", "There it is! The {thing}!"],
    "not_found": ["I can't find the {thing}. Maybe it's hiding!"],
    "how_far": ["That's about {dist} away!", "I think it's {dist} away!"],
    "how_far_unknown": ["I can't tell right now, sorry!"],
    "tell_joke": ["Why did the duck cross the road? Because it was the chicken's day off!",
                  "What do you call a duck that gets all A's? A wise quacker!",
                  "What time does a duck wake up? At the quack of dawn!",
                  "Why do ducks have feathers? To cover their butt quacks! Hehe!"],
    "sing": ["La la la, I'm a little duck, la la la, wish me luck!", "Quack quack quack, I'm happy and I know it!"],
    "play": ["Yes! Let's play! Show me a toy!", "Playtime! What shall we play?"],
    "go_to_sleep": ["Okay... nighty night!", "Sleepy time. Wake me up when you need me!"],
    "wake_up": ["I'm awake! Good morning!", "Yawn... hello! I'm up!"],
    "user_sad": ["Oh no, I'm sorry you feel sad. I'm here with you!", "Aww. Would a hug help? I'm sending you a big one!",
                 "I'm sorry. You're really special, you know!"],
    "user_happy": ["Yay! That makes me happy too!", "Hooray! Happy dance!"],
    "time": ["It's {time}!"],
    "introduce": ["Nice to meet you, {person}! I'll remember you!", "Hello {person}! What a lovely name!"],
    "chat": ["Ooh, tell me more!", "Really? That's so interesting!", "Hehe, I like talking with you!"],
    "unknown": ["Hmm? Could you say that again?", "Sorry, I didn't quite catch that!"],
    "fell": ["Oopsie! I fell over! Could you help me up, please?", "Whoops! I'm on the floor! A little help?",
             "Uh oh, I tumbled! Can you stand me up?"],
    "helped_up": ["Thank you! You're my hero!", "Yay, I'm up! Thanks, friend!"],
    "picked_up": ["Wheee! I'm flying!", "Up up and away!"],
    "put_down": ["Back on my feet!", "Thanks for the ride!"],
    "lonely": ["Hello? Anyone want to play?", "La la la... I wonder where everyone is!"],
    "obstacle": ["Oops, something's in my way!", "Hmm, a wall! Turning around!"],
    "toy": ["Ooh! Is that a toy? Can we play?", "A toy! A toy!"],
    "new_face": ["Ooh, a new friend! Hello! I'm PIP!", "Hi there! I don't think we've met. I'm PIP!"],
    "sleepy": ["Yaaawn... I'm getting sleepy.", "My battery feels sleepy..."],
}


def say(intent, rng=random, **kw):
    options = REPLIES.get(intent) or REPLIES["unknown"]
    text = rng.choice(options)
    kw.setdefault("name", "")
    if kw["name"] and not kw["name"].startswith(" "):
        kw["name"] = " " + kw["name"]
    kw.setdefault("feeling", "happy")
    kw.setdefault("time", time.strftime("%H:%M"))
    try:
        return text.format(**kw)
    except KeyError:
        return text


KINDS = ("ball", "block", "cup", "duck", "book", "bottle", "teddy", "banana", "car", "phone", "thing")


def _is_kind(label):
    """'cup' or 'red ball' is a kind of thing; anything else is a name someone taught PIP"""
    return label.split()[-1] in KINDS


def describe_seen(things, faces):
    """'you, Rex and a cup': taught names as they are, kinds with 'a'/'an'; a taught name replaces
    the kind seen in the same place"""
    parts = []
    if faces:
        parts.append("you" if len(faces) == 1 else f"{len(faces)} people")
    named = [t for t in things if not _is_kind(t.label)]
    words = []
    for t in sorted(things, key=lambda t: -t.score):
        if _is_kind(t.label):
            if any(abs((n.body_yaw or n.yaw) - (t.body_yaw or t.yaw)) < 8 and
                   abs((n.body_pitch or n.pitch) - (t.body_pitch or t.pitch)) < 8 for n in named):
                continue                                  # it's the thing PIP knows by name
            w = ("an " if t.label[0] in "aeiou" else "a ") + t.label
        else:
            w = t.label
        if w not in words:
            words.append(w)
    parts += words[:3]
    if not parts:
        return "nothing much, just the room"
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]
