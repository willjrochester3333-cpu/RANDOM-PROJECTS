# Credits and license

PIP Mini is a fan design inspired by **Microduck** by **Pollen Robotics**.  PIP is not affiliated
with or endorsed by Pollen Robotics.  Keep PIP builds non-commercial, and don't put Pollen
Robotics' names or logos on them.

## What comes from Microduck

- **Shape.** These outlines were traced from the Microduck 3D model files by Pollen Robotics,
  <https://github.com/pollen-robotics/microduck_rl>, licensed
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/):
  - PIP Mini's head hood and bill (`HOOD_TOP`, `HOOD_W` and `BILL_W` in
    [`blender/build_pip.py`](blender/build_pip.py));
  - its thigh pods and ankle gussets (`THIGH` and `GUSSET` in the same file).
- **Proportions.** The head and the legs keep the Microduck's proportions and joint layout,
  measured from the same files: the head is scaled by 0.924 and the legs by 0.84.

## What PIP Mini changed

- a new chest, 104 mm tall, sized round an upright Raspberry Pi 5;
- two 1-DOF arms;
- a new face round a small OV5647 camera and a laser, with an eye ring lit by LEDs;
- 9 g hobby servos, with brackets and horns to suit them;
- all-new internals: the Pi 5, a PCA9685 servo board, two UBECs, the sensors and the battery
  backpack.

## License of the PIP 3D design

Because it is an adaptation of those model files, the **PIP 3D design is licensed under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)**.  That covers:
- the shape data and geometry code in `blender/build_pip.py`;
- `blender/pip.blend` and `blender/pip.glb`;
- every image in `renders/` except `renders/legacy/`;
- the viewer's copies of those images and its model data (`viewer/img/`, `viewer/pip_data.json`);
- the 3-D physics model `sim/pip3d.xml`, whose collision shapes are traced from the 3D model.

If you share it or a change of it:
- credit Pollen Robotics (with the link above) and PIP;
- link to the license;
- say what you changed;
- keep it non-commercial;
- share your version under CC BY-NC-SA 4.0 too.

This is a summary only: the [legal code](https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode)
is what applies.

The Microduck model files themselves are **not** included in this repository.  Two parts of the
folder do not come from Microduck:
- the first PIP design, in `blender/legacy/` and `renders/legacy/`;
- the simulation, docs, helper scripts and the viewer page's code, which only describe PIP.

The viewer page loads [three.js](https://threejs.org/) r147 (MIT License) from the jsDelivr CDN.

## The software and what it uses

PIP's own software (`pi/`, `train/`) and the models it trained (`pi/models/`) are part of this
project.  It uses these, each under its own licence; none of their files are kept in this
repository except where noted:

| What | Used for | Licence |
|---|---|---|
| [openWakeWord](https://github.com/dscripka/openWakeWord) speech-feature models (`melspectrogram.onnx`, `embedding_model.onnx`) | hearing "hey PIP" | code Apache-2.0; the pre-trained models **CC BY-NC-SA 4.0**: another reason to keep PIP non-commercial.  The installer downloads them. |
| [PocketSphinx](https://github.com/cmusphinx/pocketsphinx) and its US English model | speech to words, keyword spotting | BSD-2-Clause |
| [Vosk](https://alphacephei.com/vosk/) and its small English model | speech to words (optional, downloaded by the installer) | Apache-2.0 |
| [OpenCV](https://opencv.org/) and its Haar / LBP face finders | faces, pictures | Apache-2.0 (finders: BSD/Intel licence) |
| [ONNX Runtime](https://onnxruntime.ai/), [NumPy](https://numpy.org/) | running the models | MIT, BSD |
| [eSpeak NG](https://github.com/espeak-ng/espeak-ng) | PIP's voice (and synthetic voices in training) | GPL-3.0 (run as a separate program) |
| [Piper](https://github.com/rhasspy/piper) (optional) | a more natural voice | MIT; check the licence of the voice you pick |
| [MBROLA](https://github.com/numediart/MBROLA) voices, [Flite](https://github.com/festvox/flite) | more synthetic voices, in training only | their own licences (non-commercial for some MBROLA voices) |
| [MuJoCo](https://mujoco.org/) | the physics simulation, in training only | Apache-2.0 |
| [PyTorch](https://pytorch.org/), [CMA-ES (`cma`)](https://github.com/CMA-ES/pycma), [scikit-learn](https://scikit-learn.org/) | training only | BSD |
| [Labeled Faces in the Wild](http://vis-www.cs.umass.edu/lfw/) photos, via [scikit-image](https://scikit-image.org/)'s data | faces pasted into rendered rooms, in simulation only | for research use; not kept in this repository |
