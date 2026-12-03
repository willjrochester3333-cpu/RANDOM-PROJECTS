# Living World — build roadmap & progress log

Working session: started Wed 2 Dec 2026 19:05 UTC, deadline **Thu 3 Dec 2026 16:00 UTC (4 PM UK)**.
Branch: `claude/lucid-albattani-3k06nv`. Commit + push often.

User choices (asked at start): browser app · deadline 4 PM UK Thu · watch + optional god powers · realistic history (no magic).

## Core requirements
- [x] Fictional procedurally generated world shown on a zoomable map
- [x] People/civilizations start in an Iron Age-like era
- [x] Challenges: plagues, wars (+ famine, disasters, rebellions, invasions...)
- [x] Time-based: 1 real day = 10 in-world years (configurable)
- [x] World keeps aging while offline: on boot it fast-forwards (catch-up)
- [x] Optional god powers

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
- 19:05 started; asked questions (browser app, 4 PM UK deadline, watch + powers, realistic)
- 19:20 world generation: Voronoi mesh, tectonic plates, climate/winds/rain, rivers/lakes, biomes, provinces
- 19:35 simulation core: nations, people/dynasties, tech tree (85 techs, 11 eras), wars/armies/battles,
  plagues (SIR), disasters, religion, culture, trade, history snapshots
- 19:50 balancing via tools/headless.mjs (pop growth, plague rates, tech pacing: Industrial ~Y1900, Space ~Y2400)
- 20:00 browser app: map renderer, panels, clock (1 day = 10 years), catch-up time-lapse, IndexedDB saves
- 20:02 first commit + push; 20:10 published hosted version https://claude.ai/artifact/RSxexhwarhi2DJzUcHHBya
- 20:10-20:25 late history (great wars, nukes, space age, crises, hordes, regime fatigue), History book,
  family trees, tests (determinism + exact save/load continuation), long runs (6000 yrs, <10 MB),
  stress test (12 worlds, no crashes), map polish (seas, glyphs, wonders, disasters), seasons,
  ordinary lives, follow realms, cloud sync (db capability, chunked gzip), README + screenshots
- 20:30-20:50 chronicle prose variety + articles, unions, migrations, first contact, Known World mode,
  quality pass (epidemic tuning, importance), dark theme + a11y, Histomap, faith streams, omens,
  history-book download, sandbox fork, strategic resources
- (paused ~20:50-00:00: the user's usage limit; resumed on their request)
- 00:05 sim 35% faster (army index, typed BFS, power cache); 1 year away catches up in ~23 s
- NOTE: world-gen output must stay stable (saves regenerate the map from the seed) -> gate changes on genVersion
- 00:10 war sides outlined on the map, clickable chronicle years, big events on the time slider,
  rise-and-fall chart per realm, names for mountain ranges/deserts/forests/lakes
- 00:20 "A family through the ages": follow an ordinary family of any province generation by
  generation, shaped by the real battles, plagues, famines, conquests and conversions there
- 00:25 ships and caravans travel the trade routes; sea lanes follow the water; grammar fixes
- 00:30 find anything by name, wonders of the world (Seven Wonders), ambient motion pauses when idle
- 00:36 named periods of history (hegemony, rivalry/three powers, plague years, dark age,
  warring states, long peace, era names) on a timeline in the History tab
- 00:42 coin portraits for rulers and notable people; tribal lands labelled on the map
- 00:48 the Fall: a rare far-future collapse; lost knowledge is rediscovered slowly over centuries
- 00:52 what names mean: consistent per-language glosses for places, realms, people and the world
- 00:57 globe view: orthographic projection of the live map, night-side city lights, pick to open
- 01:01 news sheet: era-styled front page for any year (headline, sections, obituaries, adverts)
- 01:03 time-lapse film of the whole history (MediaRecorder, framed on the land, captioned)
- 01:06 generative music by age and mood (Web Audio; off by default)
- 01:11 ask the chronicler (hosted): Claude answers questions from a dossier + lookup tools
- 01:14 places are renamed by new peoples after centuries; conquerors' cities named after them
- 01:16 holy cities: their loss and recovery, and holy wars called to win them back
- 01:19 realm stories: each realm's life in a few sentences on its page
- 01:31 tree of peoples: family tree of peoples + words drifting by sound laws
- 01:34 atlas page: decorated high-resolution map poster of any year and map mode
- 05:07 beliefs and customs: gods, creation myths, rites, feasts and burial for every faith
- 05:11 history quiz: ten questions from the world's own record, with score and best
- 05:15 battle plans: each battle drawn with its ground, armies of the age and decisive move
- 05:16 generals' battles and the bloodiest battles of all time, linked to their plans
- 05:18 scripts: every people writes in an invented script inherited and changed by its descendants
- 05:25 pirates: raiding bands with captains and havens, hunted by navies, on the map and in the pages
- 05:37 city views: every town drawn in the style of its climate, faith and age, with its wonders, ships, weather and troubles
- 05:42 excavations: a trench through any town's history, with coins, inscriptions, battle debris, burnt layers and plague pits
- 05:48 the Games: four-yearly games with hosts, boycotts, wartime cancellations, champions and an all-time table
- 05:51 milestones: 29 achievements for the watcher, witnessed or done, kept across worlds
- 05:55 legends: each people's myths about its own real past, set against the chronicles
- 05:58 travellers' accounts: a neighbour's visitor describes each realm from its real data, with opinions
- 06:04 their sky: per-people constellations, inherited star names sound-shifted, heroes set among the stars
- 06:11 their reckoning: each people's calendar (shape, new year, months, week, era), months renamed for great rulers, date in each realm
- 06:19 letters between rulers: era-styled diplomatic correspondence from real relations, wars, plagues, marriages
- 06:22 census: population pyramids shaped by era life tables and dented by the realm's real plagues, wars, famines and booms
- 06:26 elections: parties of each age, hemicycles, coalitions and verdicts on each term, matching the sim's elected leaders
- 06:29 sayings: proverbs from each people's real history in its own vocabulary, inherited and sound-shifted
- 06:58 their map of the world: mappa mundi / sea chart / printed atlas by era, with exonyms said in the mapmakers' own sounds
- 07:32 songs: inherited musical traditions, folk songs, hymns, laments, war songs and anthems with staff notation, lyrics and Web Audio playback
- 10:40 heraldry: house arms with blazons, inherited heralds' taste, wax seals before heraldry, labels/quartering/lozenges, realm arms from flags, rolls of arms
- 10:58 campaign maps: regional war maps from reconstructed borders, numbered battles by victor, month-by-month replay
- 11:12 plague spread maps: per-province arrival months recorded by the epidemic model, sequential-shaded spread map with replay and realm order; phone-sized canvases for regional maps
