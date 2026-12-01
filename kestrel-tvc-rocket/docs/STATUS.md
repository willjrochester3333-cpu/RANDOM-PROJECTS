# KESTREL-2 status check (Tuesday 1 December 2026)

**Where we are:** the rocket is fully designed, simulated, tested in software and documented, and every file you
need to build it is ready. Nothing has been built or flown yet. The next step is to order: the flight-computer
board (v3) and the parts on the [shopping list](BOM.md).

## What changed today: the telemetry radio is left out (mounts kept)

You chose to leave the radio out and keep its mounts. What that means:

| | Now | If you add the radio later |
|---|---|---|
| In the rocket | the radio cradle (with its two cable ties threaded) and the antenna mount are glued in, empty; the board's radio socket stays empty | buy the radio pair, antenna and extension lead, drop the radio into the cradle, plug it in (BUILD_GUIDE §6, "Adding the radio later") |
| Nose ballast | **48 g** (was 51 g) | 51 g: pour about 9 more M3 nuts into the nose tip and redo the balance test |
| Mass with the F35 and 25 g of payload | **916 g** (was 952 g) | 951 g |
| Apogee on the F35 (calm, 25 g payload) | **{F35_NOM} m** (was 157 m) | about 157 m |
| Firmware | **3.01** (new motor tables for the lighter rocket) | no change needed: {RADIO_CHECK} |
| During a flight | no live view, no landing prediction: watch it down, follow the landing beeps; the whole flight comes over USB into Mission Control's replay after landing | live view at 55 frames a second and the live landing prediction |
| Cost | **≈ £316–337**, motors extra | ≈ £83–102 more |

## The rocket in numbers (as it will be built)

| | |
|---|---|
| Apogee on the TSP F35 | **{F35_NOM} m** calm with 25 g of payload ({F35_EMPTY} m with an empty bay); Monte Carlo mean {F35_MEAN} m, 90 % of flights {F35_P5}–{F35_P95} m |
| Apogee on the TSP E20 | about {E20_NOM} m with 25 g of payload; about **{FF1_P50} m** on the first flights (no payload) |
| Lift-off mass | 916 g (F35, 25 g payload) |
| Stability | +0.72 to +0.84 calibres at lift-off, +0.91 to +1.03 at burn-out (48 g of nose ballast) |
| Landing | {LAND_VZ} m/s under the 36 in parachute; drifts about {PER_MS} m for every 1 m/s of wind |
| Recovery area | F35: 500 m downwind (wind up to 6 m/s) or 250 m (3 m/s or less); E20: 150 m |
| Cost | ≈ £316–337, motors extra; the [shopping list](BOM.md) is also a [spreadsheet to tick off](https://claude.ai/artifact/KmK2yUFyXcXdKwbsBvGThZ), where the radio is now under "Later (optional)" |

## Tests run on this design

| Test | Result |
|---|---|
| Scenario and fault suite (47 cases) | **{SC_PASS} of {SC_PASS}** graded cases pass (+{SC_INFO} informational) |
| Monte Carlo (1000 F35, 400 E20, 100 D20) | **{MC_OK} of {MC_N}** meet every normal-flight criterion |
| First-flight study (700 E20 flights) | **{FF_OK} of {FF_N}** |
| Stress Monte Carlo (double error spreads, wind to 9 m/s) | {ST_OK} % meet every criterion; **{ST_SAFE} %** land safely under the parachute |
| Tab-effectiveness Monte Carlo (200) | {TAB_OK} of 200 |
| RocketPy cross-check | agrees within {RP_WORST} % |
| The rocket with the radio added later (51 g ballast, firmware 3.01) | {RADIO_ROW} |
| Flight firmware 3.01 | 375,621 flight-core checks + 148 firmware-logic checks pass; 0-warning build; UF2 ready |
| CAD | all 40 printed parts watertight and printable as exported; 2485 part pairs with no overlaps (the radio parts included, so they still drop in); mechanism sweeps clean |
| PCB v3 | unchanged: DRC 0 violations, all 65 nets routed |

The radio-specific tests from the last round still stand for when it is added: the page's radio decoder against
pymavlink frames, a whole flight through a simulated radio link in a headless browser, and the landing prediction
({PRED_NOTE}).

## Honest gaps

- **Height:** {F35_NOM} m against the 200 m you asked for. The multi-flight changes cost 48 g; leaving the radio out won
  back {GAIN} m of the 13 m it cost (its cradle and antenna mount stay, and the ballast is 2 g more than before the
  radio).
- **No live data in flight** without the radio: you find the rocket by watching it down and by its beeps (the
  digits are the apogee). The recovery-area rules do not depend on the radio.
- **Prices:** the E20 has no price yet. The radio's antenna and extension lead (only needed if you add it) were not
  price-checked.
- **Not read directly:** Ofcom's IR 2030 (only relevant once the radio is added).
- **Unknown:** the unbranded camera's real field of view. The lens port leaves ±62° across and 38° up / 40° down clear.

## What to do next

1. Order the PCB v3 from JLCPCB ([PCB.md](PCB.md#ordering-from-jlcpcb)); it keeps the radio socket.
2. Buy the parts ([BOM.md](BOM.md) or the spreadsheet): everything marked Required, two TSP E20 twin packs and an
   F35 twin pack.
3. Print the 40 parts, including the radio cradle and antenna mount.
4. Build ([BUILD_GUIDE.md](BUILD_GUIDE.md)): thread the two cable ties into the radio cradle before gluing it in; 48 g
   of nose ballast, then the balance test. Run bench tests A1–A21 and A24 and field tests B1–B4
   ([TEST_PLAN.md](TEST_PLAN.md); A22, A23, B5 and B6 are for the radio).
5. Fly: E20 with the tabs off, E20 with the tabs on, then the F35, each in no more than 3 m/s of wind for the first two.
