# Living World — build roadmap & progress log

Working session: started Wed 2 Dec 2026 19:05 UTC, deadline **Thu 3 Dec 2026 16:00 UTC (4 PM UK)**.
Branch: `claude/lucid-albattani-3k06nv`. Commit + push often.

User choices (asked at start): browser app · deadline 4 PM UK Thu · watch + optional god powers · realistic history (no magic).

## Core requirements
- [ ] Fictional procedurally generated world shown on a zoomable map
- [ ] People/civilizations start in an Iron Age-like era
- [ ] Challenges: plagues, wars (+ famine, disasters, rebellions, invasions...)
- [ ] Time-based: 1 real day = 10 in-world years (configurable)
- [ ] World keeps aging while offline: on boot it fast-forwards (catch-up)
- [ ] Optional god powers

## Architecture
- Vanilla JS ES modules in `src/`, bundled by esbuild into one self-contained `dist/living-world.html`
- `src/core`  rng, noise, utils
- `src/world` world generation (mesh, terrain, climate, rivers, biomes, provinces)
- `src/lang`  procedural languages / names
- `src/sim`   simulation (monthly tick): demography, nations, people, tech, war, plague, religion, culture, trade, disasters, events
- `src/ui`    map renderer + panels
- `src/persist` IndexedDB saves, export/import
- `tools/headless.mjs` runs the sim in Node for testing/balancing

## Phases
1. Foundation: scaffold, world gen, map renderer, camera, UI shell
2. Core sim: names, cultures, religions, nations, demography, rulers, tech, wars, plagues, disasters, chronicle, clock + catch-up + saves
3. UI depth: entity panels, chronicle filters, charts, history replay, catch-up summary, god powers, settings, export/import, flags
4. Sim depth: religions/schisms, culture drift, great people, wonders, trade routes, colonization, revolutions, hordes, modern/space ages, narrative history
5. Polish: performance, mobile, README, screenshots

## Progress log
- 19:05 started
