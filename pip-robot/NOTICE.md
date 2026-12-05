# Credits and license

PIP is a fan design inspired by **Microduck** by **Pollen Robotics**.  PIP is not affiliated
with or endorsed by Pollen Robotics.  Keep PIP builds non-commercial, and don't put Pollen
Robotics' names or logos on them.

## What comes from Microduck

- **Shape.** The outlines of PIP's head hood, bill, thigh pods and ankle gussets (`HOOD_TOP`,
  `HOOD_W`, `BILL_W`, `THIGH` and `GUSSET` in [`blender/build_pip.py`](blender/build_pip.py)) were
  traced from the Microduck 3D model files by Pollen Robotics,
  <https://github.com/pollen-robotics/microduck_rl>, licensed
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
- **Proportions.** PIP's overall proportions and joint layout were measured from the same
  Microduck files and scaled by 1.4.

## What PIP changed

PIP scales Microduck by 1.4 and changes the following:
- a chest 40 mm taller, to fit the electronics;
- two 1-DOF arms;
- a new face around a Raspberry Pi AI Camera, a laser and an OLED, with an LED eye ring;
- off-the-shelf Feetech STS servos, with brackets and horns to suit them;
- all-new internals: Raspberry Pi 5, AI HAT+ 2, power bay and battery backpack.

## License of the PIP 3D design

Because it is an adaptation of those model files, the **PIP 3D design is licensed under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)**.  That covers:
- the shape data and geometry code in `blender/build_pip.py`;
- `blender/pip.blend` and `blender/pip.glb`;
- every image in `renders/` except `renders/legacy/`;
- the viewer's copies of those images and its model data (`viewer/img/`, `viewer/pip_data.json`).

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
