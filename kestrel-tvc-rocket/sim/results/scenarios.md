# Scenario & fault-injection results (real flight code in the loop)

| case | description | apogee m | max tilt boost ° | max tilt coast ° | max gimbal ° | roll rate boost / coast °/s | max tab ° | deploy − apogee s | speed at deploy m/s | landing m/s | drift m | verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nominal_calm | F35, no wind | 168 | 0.5 | 0.2 | 0.3 | 6 / 10 | 2.0 | +0.03 | 0.3 | 5.1 | 1 | **PASS**  |
| nominal_wind3 | F35, 3 m/s wind + gusts (baseline) | 168 | 0.7 | 0.9 | 1.2 | 8 / 8 | 3.8 | +0.03 | 4.2 | 5.1 | 154 | **PASS**  |
| wind6_gusty | F35, 6 m/s wind, 1.5 m/s gusts | 168 | 0.9 | 1.4 | 1.3 | 9 / 4 | 13.4 | +0.03 | 9.3 | 5.1 | 319 | **PASS**  |
| wind9_limit | F35, 9 m/s wind (UKRA/NAR wind limit) | 167 | 1.0 | 1.5 | 1.3 | 5 / 3 | 14.3 | +0.02 | 14.2 | 5.0 | 449 | **PASS**  |
| rod_tilt5 | rod tilted 5 deg downwind (rocket holds the rod direction) | 166 | 5.0 | 5.2 | 0.9 | 7 / 5 | 14.4 | +0.04 | 6.8 | 5.1 | 169 | **PASS**  |
| rod_1.5m_wind6 | 1.5 m launch rod, 6 m/s wind + 1.5 m/s gusts | 168 | 0.9 | 1.4 | 1.3 | 8 / 4 | 13.3 | +0.04 | 9.3 | 5.1 | 319 | **PASS**  |
| wind6_payload50 | 6 m/s wind + gusts with the maximum 50 g payload | 160 | 0.9 | 1.5 | 1.5 | 5 / 4 | 13.0 | +0.03 | 9.2 | 5.2 | 266 | **PASS**  |
| misalign_1p5 | 1.5 deg thrust misalignment (badly seated motor) | 167 | 1.6 | 1.0 | 1.6 | 13 / 5 | 6.1 | +0.04 | 4.2 | 5.1 | 152 | **PASS**  |
| fin_cant2 | 2 deg fin cant: strong roll torque the tabs must cancel | 168 | 0.6 | 0.9 | 0.9 | 26 / 26 | 7.2 | +0.03 | 4.3 | 5.1 | 154 | **PASS**  |
| fin_misalign | fins glued crooked: +1.0 / -0.5 / +0.8 / -0.2 deg | 168 | 0.7 | 0.8 | 1.1 | 9 / 8 | 3.9 | +0.03 | 4.3 | 5.1 | 154 | **PASS**  |
| cg_aft_20mm | CG 20 mm further aft than predicted | 168 | 0.6 | 0.5 | 0.4 | 6 / 8 | 2.9 | +0.03 | 4.4 | 5.1 | 156 | **PASS**  |
| heavy_15pct | airframe 15% heavier than predicted | 132 | 0.7 | 0.9 | 1.3 | 4 / 9 | 10.4 | +0.04 | 3.7 | 5.4 | 112 | **PASS**  |
| cd_plus20 | drag 20% higher than predicted | 163 | 0.7 | 1.0 | 1.1 | 8 / 6 | 3.6 | +0.04 | 4.2 | 5.1 | 135 | **PASS**  |
| payload_0g | empty payload bay | 176 | 0.7 | 1.1 | 0.9 | 9 / 8 | 3.6 | +0.04 | 4.4 | 5.0 | 157 | **PASS**  |
| payload_50g | maximum payload 50 g | 160 | 0.7 | 0.8 | 1.3 | 7 / 8 | 3.5 | +0.03 | 4.1 | 5.2 | 131 | **PASS**  |
| tvc_gains_x0.5 | TVC gains halved | 168 | 1.5 | 1.5 | 1.1 | 7 / 5 | 3.4 | +0.03 | 4.2 | 5.1 | 152 | **PASS**  |
| tvc_gains_x2 | TVC gains doubled | 168 | 0.3 | 1.0 | 1.2 | 10 / 7 | 3.8 | +0.03 | 4.3 | 5.1 | 154 | **PASS**  |
| tab_gains_x0.5 | tab (roll + coast) gains halved | 168 | 0.7 | 1.7 | 1.0 | 11 / 9 | 4.2 | +0.03 | 4.1 | 5.1 | 153 | **PASS**  |
| tab_gains_x2 | tab (roll + coast) gains doubled | 168 | 0.7 | 0.6 | 1.1 | 7 / 5 | 3.8 | +0.03 | 4.3 | 5.1 | 154 | **PASS**  |
| tab_eff_minus40 | tabs 40% less effective than predicted | 168 | 0.7 | 1.6 | 1.3 | 7 / 5 | 5.6 | +0.03 | 4.1 | 5.1 | 153 | **PASS**  |
| tab_eff_plus40 | tabs 40% more effective than predicted | 168 | 0.6 | 0.6 | 0.9 | 10 / 8 | 2.8 | +0.03 | 4.3 | 5.1 | 154 | **PASS**  |
| slow_servos | all servos half speed, 25 ms lag, extra backlash | 168 | 0.9 | 1.1 | 0.7 | 7 / 8 | 3.6 | +0.03 | 4.3 | 5.1 | 154 | **PASS**  |
| imu_misalign2 | IMU mounted 2 deg crooked | 168 | 0.6 | 0.8 | 1.3 | 7 / 8 | 3.3 | +0.03 | 4.3 | 5.1 | 154 | **PASS**  |
| gyro_drift | gyro bias drifting 10x faster than spec | 168 | 0.7 | 0.8 | 1.2 | 7 / 8 | 3.3 | +0.03 | 4.3 | 5.1 | 154 | **PASS**  |
| roll_program | camera panorama: 90 deg/s roll programme in the coast | 168 | 0.7 | 1.0 | 1.2 | 8 / 107 | 4.2 | +0.03 | 4.2 | 5.1 | 154 | **PASS**  |
| coast_rate_only | tabs only damp pitch/yaw in the coast (no attitude hold) | 168 | 0.7 | 5.2 | 1.2 | 8 / 8 | 4.4 | +0.03 | 3.4 | 5.1 | 150 | **PASS**  |
| tabs_disabled | tabs switched off in the settings (TVC only, like KESTREL-1) | 168 | 0.9 | 20.5 | 3.3 | 210 / 262 | 0.0 | +0.03 | 2.5 | 5.1 | 146 | **PASS**  |
| motor_D20 | TSP D20-0 in the adapter: optional, no longer in the flight programme (too low for a relaxed parachute) | 16 | 0.3 | 4.4 | 0.7 | 1 / 4 | 14.4 | +0.04 | 1.0 | 5.1 | 6 | **PASS**  |
| motor_E20 | TSP E20-0 in the 24 mm adapter, 25 g payload, 3 m/s wind + gusts | 45 | 0.2 | 2.1 | 0.7 | 2 / 3 | 9.0 | +0.05 | 2.3 | 5.1 | 33 | **PASS**  |
| e20_flight1_tvc_only | FIRST FLIGHT: E20, TVC only (tabs 0), no payload, 3 m/s wind + gusts | 48 | 0.2 | 1.8 | 1.0 | 54 / 72 | 0.0 | +0.05 | 2.4 | 5.0 | 39 | **PASS**  |
| e20_flight2_tabs | SECOND FLIGHT: E20, TVC + tabs, no payload, 3 m/s wind + gusts | 48 | 0.2 | 2.1 | 0.7 | 1 / 1 | 9.8 | +0.05 | 2.4 | 5.0 | 39 | **PASS**  |
| e20_flight1_tvc_dead | FAULT on the first flight: E20, tabs off and the TVC servos dead, 3 m/s | 47 | 18.5 | 46.1 | 0.0 | 54 / 74 | 0.0 | +0.04 | 3.2 | 5.1 | 22 | **PASS**  |
| motor_curve | F35 performing like its published test curve instead of its rating | 174 | 0.7 | 0.9 | 0.8 | 9 / 3 | 4.4 | +0.03 | 4.3 | 5.1 | 151 | **PASS**  |
| unarmed_launch | FAULT: launched before calibration finished (1 s on the pad) | 159 | 20.4 | 58.4 | 0.0 | 210 / 264 | 0.0 | +0.02 | 7.8 | 5.1 | 89 | **PASS**  |
| tvc_off_calm | FAULT: TVC servos dead, calm | 168 | 3.6 | 0.8 | 0.0 | 5 / 5 | 10.0 | +0.04 | 0.5 | 5.1 | 5 | **PASS**  |
| tvc_off_wind3 | FAULT: TVC servos dead, 3 m/s wind (tabs still steer) | 168 | 4.4 | 1.2 | 0.0 | 4 / 3 | 11.4 | +0.03 | 4.1 | 5.1 | 150 | **PASS**  |
| servo_hardover | FAULT: TVC pitch servo jams at full deflection at T+0.5 s | 25 | 159.2 | 0.0 | 6.5 | 40 / 0 | 14.4 | -0.79 | 26.2 | 5.1 | 30 | **PASS** contained near pad |
| tab_hardover | FAULT: tab 1 jams at full deflection at T+1 s | 129 | 2.6 | 174.1 | 4.0 | 106 / 584 | 16.0 | -0.04 | 7.9 | 5.1 | 133 | **PASS**  |
| tab_stuck | FAULT: tab 2 freezes at T+0.5 s | 168 | 0.7 | 1.2 | 1.2 | 11 / 14 | 6.3 | +0.03 | 4.2 | 5.1 | 153 | **PASS**  |
| tabs_dead | FAULT: all four tab servos dead from launch | 168 | 1.1 | 21.1 | 1.1 | 210 / 262 | 0.0 | +0.03 | 2.4 | 5.1 | 145 | **PASS**  |
| passive_calm | FAULT: all 6 steering servos dead (TVC + tabs), calm | 160 | 17.4 | 39.6 | 0.0 | 207 / 260 | 0.0 | +0.04 | 8.0 | 5.1 | 61 | **PASS**  |
| passive_wind3 | FAULT: all 6 steering servos dead, 3 m/s wind | 160 | 19.9 | 63.2 | 0.0 | 210 / 265 | 0.0 | +0.02 | 7.6 | 5.1 | 83 | **PASS**  |
| passive_empty_bay | FAULT: all steering dead + empty payload bay (least stable), 3 m/s | 167 | 20.1 | 60.1 | 0.0 | 222 / 277 | 0.0 | +0.02 | 7.8 | 5.0 | 93 | **PASS**  |
| baro_dead | FAULT: barometer dies at T+1 s | 168 | 0.7 | 1.0 | 1.1 | 7 / 6 | 4.4 | +1.28 | 12.9 | 5.1 | 125 | **PASS**  |
| passive_wind6 | FAULT: all steering dead in 6 m/s wind (why first flights need <= 3 m/s) | 162 | 19.3 | 66.0 | 0.0 | 213 / 268 | 0.0 | +0.02 | 5.3 | 5.1 | 216 | **INFO** informational |
| no_chute | FAULT: parachute fails to deploy (shows why ground tests matter) | 168 | 0.7 | 0.9 | 1.2 | 8 / 8 | 3.8 | +0.03 | 4.2 | 51.0 | 42 | **INFO** informational |
| motor_E12 | TSP E12-0: NOT for KESTREL-2 (too little thrust for its mass) | 34 | 0.2 | 2.8 | 0.4 | 3 / 2 | 14.4 | +0.05 | 2.2 | 5.1 | 23 | **INFO** informational |
