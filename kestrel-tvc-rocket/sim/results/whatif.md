# Drag build-up and what-if flights (`sim/whatif.py`)

Drag build-up at 40 m/s, coasting (`Cd0` = 0.85, every term includes the 8 % allowance):

| Term | Cd |
|---|---|
| body skin friction | 0.282 |
| base | 0.132 |
| fin + leg skin friction | 0.080 |
| fin trailing edges | 0.071 |
| fin band fairing | 0.063 |
| fin leading edges | 0.042 |
| launch lugs (2) | 0.040 |
| leg sleeve boat-tails | 0.029 |
| nose | 0.022 |
| leg bolt heads / nuts | 0.021 |
| tab hinges / linkages | 0.017 |
| camera brow | 0.017 |
| feet | 0.012 |
| gimbal gap | 0.011 |
| battery-hatch door | 0.005 |
| camera door | 0.005 |

Dry mass with 25 g payload, no motor: 824 g

| Change (passive, calm, 1 m rod) | F35 apogee | rod-exit speed |
|---|---|---|
| **as designed** (rated 65 Ns, 25 g payload) | 167.9 m | 9.6 m/s |
| empty payload bay | 176.2 m | 9.7 m/s |
| maximum 50 g payload | 159.9 m | 9.4 m/s |
| F35 delivering its published curve (67 Ns) | 174.1 m | 9.2 m/s |
| 48 g lighter (= no nose ballast; margin would fall to +0.19 cal) | 184.2 m | 9.9 m/s |
| 50 g lighter | 184.9 m | 9.9 m/s |
| 100 g lighter | 203.6 m | 10.3 m/s |
| drag 20 % lower | 173.6 m | 9.6 m/s |
| TSP E20 in the 24 mm adapter (the first two flights) | 44.8 m | 6.2 m/s |
| TSP D20 in the 24 mm adapter (optional, not in the flight programme) | 15.9 m | 6.5 m/s |

(27 s)
