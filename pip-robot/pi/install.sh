#!/bin/bash
# PIP Mini - install everything PIP's software needs on a Raspberry Pi 5
# (Raspberry Pi OS Bookworm or newer, 64-bit; Lite is fine).  Safe to run again.
#
#   bash install.sh              the software, its models, a Python environment in ~/pip-venv
#   bash install.sh --service    ... and start PIP by itself every time the Pi switches on
#   bash install.sh --extras     ... and the bigger optional models (Piper voice, Whisper)
#   bash install.sh --screen     ... and switch on I2C bus 2 for the optional little screen
#
# Downloads (about 60 MB): openWakeWord's speech-feature models (v0.5.1, Apache-2.0 code,
# models CC BY-NC-SA 4.0: fine for PIP, which is non-commercial), the small Vosk English model,
# and with --extras a Piper voice.  Nothing else leaves the Pi: PIP runs with no internet.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODELS="$HERE/models"
VENV="$HOME/pip-venv"
SERVICE=0
EXTRAS=0
SCREEN=0
for a in "$@"; do
  case "$a" in
    --service) SERVICE=1 ;;
    --extras) EXTRAS=1 ;;
    --screen) SCREEN=1 ;;
    *) echo "unknown option $a"; exit 1 ;;
  esac
done

step() { echo; echo "== $*"; }

if [ "$(id -u)" = 0 ] && [ -z "${PIP_ALLOW_ROOT:-}" ]; then
  echo "Run this as your normal user, without sudo: it asks for sudo itself where it needs it."
  exit 1
fi
ME="${USER:-$(id -un)}"

step "system packages (a few minutes)"
sudo apt update
sudo apt install -y python3-venv python3-pip python3-numpy python3-opencv opencv-data \
  python3-picamera2 python3-spidev python3-smbus2 python3-lgpio python3-gpiozero \
  espeak-ng libportaudio2 libsndfile1 alsa-utils unzip wget build-essential cmake i2c-tools

step "switch on I2C (servo board, motion sensor) and SPI (eye LEDs)"
sudo raspi-config nonint do_i2c 0
sudo raspi-config nonint do_spi 0
if [ "$SCREEN" = 1 ]; then
  BOOT=/boot/firmware/config.txt
  if ! grep -q "^dtoverlay=i2c2-pi5" "$BOOT"; then
    echo "dtoverlay=i2c2-pi5,baudrate=400000" | sudo tee -a "$BOOT" >/dev/null
    echo "  screen bus (I2C 2 on GPIO 4 and 5) switched on: reboot once this finishes"
  else
    echo "  screen bus already on"
  fi
fi

step "Python environment in $VENV (uses the system's camera and OpenCV packages)"
python3 -m venv --system-site-packages "$VENV"
"$VENV/bin/pip" install --upgrade pip
"$VENV/bin/pip" install onnxruntime pocketsphinx sounddevice soundfile
"$VENV/bin/pip" install vosk || echo "  Vosk didn't install: PIP will use PocketSphinx"
"$VENV/bin/pip" install luma.oled || echo "  luma.oled didn't install: the little screen won't work"

step "wake-word speech features (openWakeWord v0.5.1)"
mkdir -p "$MODELS/oww"
OWW=https://github.com/dscripka/openWakeWord/releases/download/v0.5.1
fetch() {  # url file sha256
  if [ -f "$2" ] && echo "$3  $2" | sha256sum -c --status; then echo "  have $(basename "$2")"; return; fi
  wget -q --show-progress -O "$2.part" "$1"
  if ! echo "$3  $2.part" | sha256sum -c --status; then
    echo "  $(basename "$2"): download doesn't match the tested file - not used"; rm -f "$2.part"; return 1
  fi
  mv "$2.part" "$2"
}
OWW_OK=1
fetch "$OWW/melspectrogram.onnx" "$MODELS/oww/melspectrogram.onnx" \
  ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f || OWW_OK=0
fetch "$OWW/embedding_model.onnx" "$MODELS/oww/embedding_model.onnx" \
  70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f || OWW_OK=0
[ "$OWW_OK" = 1 ] || echo "  WARNING: without these, PIP hears 'hey PIP' far less well.  Run this again later."

step "speech recognition model B: Vosk small English (40 MB)"
if [ ! -d "$MODELS/vosk-model-small-en-us-0.15" ]; then
  if wget -q --show-progress -O /tmp/vosk.zip https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip \
      && unzip -q /tmp/vosk.zip -d "$MODELS"; then
    rm -f /tmp/vosk.zip
  else
    rm -f /tmp/vosk.zip
    echo "  couldn't fetch Vosk: PIP will use PocketSphinx (run this again later to try once more)"
  fi
else
  echo "  have it"
fi

step "face finder files (OpenCV's, from the opencv-data package or else fetched)"
mkdir -p "$MODELS/cascades"
CV=https://raw.githubusercontent.com/opencv/opencv/4.x/data
for f in haarcascades/haarcascade_frontalface_default.xml haarcascades/haarcascade_frontalcatface_extended.xml \
         haarcascades/haarcascade_profileface.xml lbpcascades/lbpcascade_frontalface_improved.xml; do
  name=$(basename "$f")
  if [ -f "$MODELS/cascades/$name" ] || [ -f "/usr/share/opencv4/$f" ]; then echo "  have $name"; continue; fi
  if wget -q -O "$MODELS/cascades/$name.part" "$CV/$f"; then
    mv "$MODELS/cascades/$name.part" "$MODELS/cascades/$name"; echo "  fetched $name"
  else
    rm -f "$MODELS/cascades/$name.part"; echo "  couldn't fetch $name"
  fi
done

if [ "$EXTRAS" = 1 ]; then
  step "extras: Piper voice (B) and Whisper speech recognition (C)"
  "$VENV/bin/pip" install piper-tts faster-whisper || echo "  Piper or Whisper didn't install"
  mkdir -p "$MODELS/piper"
  V=https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_GB/alba/medium
  for f in en_GB-alba-medium.onnx en_GB-alba-medium.onnx.json; do
    if [ -f "$MODELS/piper/$f" ]; then continue; fi
    if wget -q --show-progress -O "$MODELS/piper/$f.part" "$V/$f"; then
      mv "$MODELS/piper/$f.part" "$MODELS/piper/$f"
    else
      rm -f "$MODELS/piper/$f.part"; echo "  couldn't fetch $f: PIP will use eSpeak"
    fi
  done
fi

step "the USB sound card as the default speaker and microphone"
CARD=$(aplay -l 2>/dev/null | awk -F'[ :]' '/USB/ {print $2; exit}')
if [ -n "${CARD:-}" ]; then
  printf 'defaults.pcm.card %s\ndefaults.ctl.card %s\n' "$CARD" "$CARD" > "$HOME/.asoundrc"
  echo "  USB sound card is card $CARD"
else
  echo "  no USB sound card found yet: plug it in and run this again"
fi

if [ "$SERVICE" = 1 ]; then
  step "start PIP at power-on (systemd service 'pip')"
  sudo tee /etc/systemd/system/pip.service >/dev/null <<EOF
[Unit]
Description=PIP Mini
After=network.target sound.target

[Service]
User=$ME
WorkingDirectory=$HERE
ExecStartPre=/bin/sleep 5
ExecStart=$VENV/bin/python -m pipmini
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
  sudo systemctl daemon-reload
  sudo systemctl enable pip
  echo "  PIP starts at power-on.  Stop: sudo systemctl stop pip   Log: journalctl -u pip -f"
fi

step "check"
cd "$HERE"
"$VENV/bin/python" - <<'EOF'
import importlib
for m in ["numpy", "cv2", "onnxruntime", "pocketsphinx", "sounddevice", "vosk", "picamera2", "spidev", "smbus2",
          "gpiozero", "luma.oled"]:
    try:
        importlib.import_module(m)
        print(f"  {m:12s} ok")
    except Exception as e:
        print(f"  {m:12s} MISSING ({type(e).__name__})")
from pipmini.voice.wakeword import SpeechFeatures
print("  wake word features:", "ok" if SpeechFeatures.available() else "MISSING")
EOF

cat <<EOF

Done.  Next (each explained in docs/SOFTWARE.md):
  source ~/pip-venv/bin/activate && cd $HERE
  python3 -m pipmini.tools.check              # every part, one at a time
  python3 -m pipmini.tools.speed              # is the Pi fast enough for every model?
  python3 -m pipmini.tools.calibrate servos   # then imu, laser, light
  python3 -m pipmini.tools.enroll             # your "hey PIP"
  python3 -m pipmini                          # PIP!
EOF
