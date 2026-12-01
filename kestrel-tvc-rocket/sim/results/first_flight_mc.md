# First-flight study: TSP E20 (`sim/first_flight_mc.py`)

Real flight code in the loop; the main Monte Carlo's dispersions (motor impulse, mass, drag, CG, sensors, servos, rod
tilt, gusts...), no payload. *Full open* = the canopy has reached its full size (latch delay + fill time).

| | Flight 1 | Flight 2 | Beyond the first-flight wind limit |
|---|---|---|---|
| flights | 300 | 300 | 100 |
| success (criteria as the main Monte Carlo) | 100.0 % | 100.0 % | 100.0 % |
| apogee, median m | 52.1 | 51.8 | 50.2 |
| apogee, 5th percentile m | 40.1 | 41.1 | 41.8 |
| latch opens at, median m | 52.1 | 51.8 | 50.2 |
| canopy fully open at, median m | 44.6 | 44.9 | 42.9 |
| canopy fully open at, 5th percentile m | 31.9 | 33.1 | 33.0 |
| canopy fully open at, lowest m | 21.7 | 26.4 | 32.3 |
| time under the open canopy, median s | 8.7 | 8.8 | 8.3 |
| time under the open canopy, shortest s | 4.2 | 4.9 | 5.6 |
| speed when the latch opens, 95th pct m/s | 2.7 | 2.8 | 5.8 |
| landing speed, 95th percentile m/s | 5.6 | 5.5 | 5.4 |
| landing distance, 95th percentile m | 40 | 43 | 88 |
| max tilt in boost, 95th percentile deg | 3.4 | 2.7 | 3.3 |
| rod exit speed, median m/s | 6.5 | 6.5 | 6.4 |
| roll rate in boost, 95th percentile deg/s | 162 | 4 | 3 |

700 flights in 1290 s.
