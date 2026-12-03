# Living World

A simulation of a fictional world whose peoples live, farm, trade, pray, invent, fight and die,
shown on a procedurally generated map. History begins in the **Iron Age** and can run all the way
to the **Space Age**.

**One real day is ten years of history**, and the world **keeps aging while you are away**. When you
open it again, it races through everything you missed as a time-lapse on the map and tells you
what happened: the wars, plagues, revolutions, new faiths, inventions and fallen empires.

![A living world in the Age of Faith](docs/thumb.jpg)

## How to run it

**Open `dist/living-world.html` in a web browser** (just double-click it). Nothing to install, no
internet needed (fonts fall back gracefully offline). Your world is saved in that browser
automatically and keeps aging even while the page is closed.

There is also a hosted copy on claude.ai (private to its owner) that can sync the same world to
your Claude account, so it follows you between devices.

## Time

| | |
|---|---|
| **Living world** (default) | Tied to the real clock: **1 day = 10 years**, so a month passes every 12 real minutes and a year every 2.4 hours. Close the page and come back later: the missed years are simulated and summarised ("While you were away…"). The speed can be changed in Settings (1, 10 or 50 years a day, or 10 or 100 years an hour); changes only affect the future. |
| **Sandbox world** | Only runs while open, at the speed you pick: paused, a month a second, a year a second, ten years a second, or as fast as possible. |

The calendar has twelve months of thirty days (Deepwinter, Thawmonth, Seedtime, Rainmonth,
Bloomtide, Highsun, Goldmonth, Harvest, Reaping, Leaffall, Frostmonth, Longnight). Snow spreads
and retreats with the seasons.

![The time-lapse of missed history](docs/catchup.jpg)

## What is simulated

- **The world**: tectonic plates raise mountain ranges and volcanoes; winds carry rain from the
  oceans and leave rain shadows and deserts; rivers and lakes form; 18 biomes; provinces with
  resources (iron, horses, spices, silk, coal, oil, uranium…).
- **Peoples**: cultures with their own procedurally generated languages (every name you see comes
  from one), which drift apart into new peoples over the centuries; assimilation of conquered lands.
- **Population**: grows towards what the land can feed, which rises with farming technology
  (about 45 million people in the Iron Age to billions in the modern era); cities grow with trade.
- **States**: tribes become chiefdoms, kingdoms and empires; city-states, republics, merchant
  republics, theocracies and steppe hordes; later constitutional monarchies, democracies,
  dictatorships and socialist states through revolutions. Realms expand, overreach, rebel,
  fragment and collapse.
- **Rulers and dynasties**: kings and queens with traits (brave, cruel, wise, pious…), skills,
  marriages, children, heirs and succession laws; regencies, succession crises and wars, murders,
  epithets like "the Conqueror" or "the Unready"; elected consuls and presidents; family trees.
- **War**: armies led by named generals march, besiege and fight named battles (terrain, forts,
  technology and morale matter); war score, peace treaties, annexation, vassals, alliances,
  rivalries, holy wars, colonial wars, wars of independence, steppe invasions, world wars, and
  (much later) nuclear weapons and deterrence.
- **Plagues**: an epidemic model (susceptible → infected → recovered) per province; diseases
  spread along borders, trade routes and with armies; quarantines; medicine reduces the toll;
  rare great pandemics.
- **Disasters and climate**: earthquakes and tsunamis, volcanic eruptions (big ones cause volcanic
  winters), floods, droughts and famines, storms, locusts, great fires, meteor strikes; slow
  climate swings; industrial warming in the modern age; global crises.
- **Faith**: folk religions at the start; prophets found new faiths with their own teachings;
  conversion spreads along borders and trade; schisms and reformations; secularism later.
- **Knowledge**: 85 technologies across 11 eras, from Iron Working to Interstellar Arks. Ideas
  spread between neighbours and trade partners; named inventors; space-age milestones.
- **Culture and trade**: trade routes between great cities, golden ages, great works and wonders
  (which can be destroyed), philosophers, artists, explorers.
- **Ordinary lives**: each province shows short sketches of everyday people shaped by the era,
  the land, their faith and what is happening around them.
- **A family through the ages**: from any province, follow one ordinary family from parent to
  child since the first years of the world. Each life is shaped by what really happened there:
  battles fought nearby, the realm's wars, plagues, famines, conquests and conversions.
- **Beliefs and customs**: every faith has its own lore, written from its record and the land around
  its holy city: a pantheon of gods with their domains, epithets and sacred animals (or one god, or
  Light against Darkness, or no gods at all), how the world began (from the real seas, mountains
  and forests of the map), its founder's calling, holy book and sayings, rites, feasts, burial
  customs and afterlife, and why a branch broke away.
- **Holy cities**: every founded faith reveres the place where it began. If unbelievers take it,
  the faithful mourn, preachers call for holy wars, and the strongest realm of the faith that can
  reach it may march to win it back.
- **Places change their names**: centuries after a new people settles a province, their own name
  for it replaces the old one, and now and then a great conqueror rebuilds a city and names it
  after themselves. Former names are kept (and found by the search).
- **Scripts**: every people writes in a script of its own — an alphabet, a script of consonants
  with vowel dots, or a syllabary; angular or rounded, slanting, hung from a headline, left to
  right or right to left. Daughter peoples inherit their parents' letters and slowly change them.
  A people's page shows its name and a letter chart in its script; each realm's name is written
  under its title in its people's script.
- **Pirates**: from the Classical age sea raiders gather in weak coastal havens near busy trade
  routes, raid shores, pass the ship to new captains, and are hunted by navies — until the age of steam.
  Their black sails show on the map; havens, captains and bands appear in the pages.
- **City views**: any town or city can be seen as a traveller would have drawn it — its climate's
  houses (huts, whitewashed flat roofs, steep timber roofs, stilt houses, then brick terraces and glass
  towers), the temple of its faith, the ruler's hall, keep or palace, walls or palisades, its wonders and
  their ruins, ships of the age in its harbour, at dawn, dusk or night, in rain or snow — and siege camps,
  plague pyres and riots when they come.
- **Excavations**: dig a trench through any town's past. Each layer is a real stretch of its
  history — the people who lived there, the realm that ruled it, the faith they kept, the name the
  town had — with the finds it left: pottery in that people's style, a stone inscribed in their script,
  coins of the rulers of the time, weapons from battles fought there, burnt layers from sacks and fires,
  ash, flood silt, plague pits, and the foundations or fallen fragments of its wonders.
- **The Games**: once the Classical age comes, a great realm may found games at its capital, held
  every four years by a host at peace. Realms at war with the host stay away, and a world war cancels
  them. The contests change with the age (footraces, wrestling and chariots; jousts and archery; fencing
  and rowing; marathons and football), each Games has a star champion, and an all-time table is kept.
- **Milestones**: 29 milestones for the watcher, kept across all your worlds — moments of history
  witnessed (the first world war, a realm that lasts a thousand years, a plague that kills a million,
  the Space Age) and things done (dig at a town, study a battle plan, use a divine power, answer a
  whole quiz). Milestones reached while you were away are announced when you come back.
- **Legends**: generations later, each people retells its own history as myth — its founding, its
  heroes, its bloodiest battle, earthquakes and eruptions, great plagues, wonders and lost kingdoms.
  Numbers swell and generals become children of the people's own gods; every legend is set beside
  what the chronicles actually record.
- **Travellers' accounts**: a visitor from a neighbouring people describes any realm — the journey,
  the capital beside their own, the ruler and the gods, the writing and the tongue (kin to theirs or
  not), houses and food, wealth and armies, and the wars, plagues, wonders and pirates of the day —
  warmly or with suspicion, depending on how the two realms get on.
- **Their sky**: the same stars shine on every people, but each draws its own figures in them and
  names them in its own tongue — the beasts and tools of the land it was born in, the throne of its
  god, and great captains of its history set among the stars. Daughter peoples keep some of their
  parents' star-figures, the old names worn down by the same sound changes as the rest of their speech.
- **Their reckoning**: every people keeps its own calendar — twelve months of thirty days, twelve
  moons and six days of waiting, nine months of forty days, eighteen of twenty… — beginning at the
  thaw, the rains or midwinter, with months named for the seasons of the land it was born in, its
  star-figures, its god and its feasts, and a week of its own. It counts the years from the founding
  of its first city, the creation of the world, a prophet's revelation, or the reign of the king.
  Great rulers may have a month renamed for them (recorded in the chronicle), and daughter peoples
  inherit the calendar with its month names sound-shifted. Each realm shows today's date as its own
  people would write it, and a year-wheel shows where in their year the world now stands.
- **Letters between rulers**: each realm's correspondence of the present decade with its enemies,
  overlord, vassals, allies, friends, rivals and neighbours, written from the real state of things
  between them (the war and its battles, the common enemy, plague or famine, a new wonder, a new
  ruler, a consort from the other's house, kin under the other's rule) in the manner of the age:
  clay tablets that greet a "brother" king or fall at an overlord's feet seven times and seven times,
  sealed charters dated in the sender's own calendar, courtly letters, notes verbales and wartime
  telegrams, and finally the confidential cables a foreign ministry sends its ambassadors.
- **Census**: any realm's people by age and sex as a population pyramid — shaped by the age (many
  children and few old people while most children die young, a bulge of young adults once medicine
  arrives, an ageing column in the last ages) and dented by the realm's own history: cohorts thinned
  by each plague that reached it, the young men lost in its wars, the children not born in plague,
  war and famine years, and the boom of births when the soldiers came home — each dent labelled.
- **Elections**: every leader the simulation elected in a republic, city-state, merchant republic or
  democracy stood for a faction or party of the age (the Few and the Many; the Court and Country
  parties; conservatives, liberals and labour; faith democrats and communists; greens and populists;
  technocrats and the Party of the Stars). Each election has votes, seats in a hemicycle, coalitions,
  turnout and who could vote at all — and the voters judge each government on its term: a lost war,
  a plague or a famine turns it out, a victory or a golden age keeps it in.
- **Sayings**: each people's proverbs, curses and turns of phrase, coined from its own history — a
  realm of theirs that fell ("to go the way of…"), the deadliest plague it suffered ("may the … take
  you!"), its longest war, rulers remembered as the Wise, the Mad or the Unready, its fastest athlete,
  a town under a volcano, a wonder that has stood for ages — and a few sayings of the land it was
  born in. Each is given in the people's own tongue, word by word from its own vocabulary, with a
  translation; daughter peoples keep their parents' older sayings, sound-shifted.
- **Their map of the world**: the known world as a people's own map-makers would draw it — in the
  early ages a round map centred on their holy city with East at the top, their own lands drawn
  large and far shores squeezed against the encircling Ocean, with sea-serpents and marvels where
  knowledge runs out; from the Renaissance a sea chart with compass roses and rhumb lines; from the
  Industrial Age a printed atlas coloured by realm. Foreign realms carry the names this people gives
  them, said with its own sounds (a realm's page also lists what its neighbours call it).
- **Songs**: every people has its own way with a tune — a mode, a metre, how far its melodies leap,
  a drone or not, and an opening figure its singers keep returning to — inherited by daughter
  peoples with small changes, so related peoples' songs sound related. From it and from their own
  history come a folk song of their homeland, a hymn to their god, a lament for their worst plague
  or a fallen realm, a war song for their greatest victory and, from the Age of Enlightenment, the
  anthem of each realm. Each is written out on a staff, sung in their own words with a translation,
  and plays in the browser with the instruments of its age (lyres and drones, organs, harpsichords,
  brass bands), the notes lighting up as they sound.
- **Heraldry**: every noble house bears arms in the proper tinctures (never metal on metal), with
  divided and patterned fields, ordinaries and charges — mullets, crescents, towers, eagles, lilies,
  bulls' heads — and a formal blazon ("Per pale Azure and Argent, a fish naiant counterchanged").
  Each people's heralds have their own taste (favourite tinctures, shield shape, charges from the
  homeland), inherited by daughter peoples. Houses that died out before heraldry are remembered by
  their wax seals. Heirs bear a label, rulers who inherit a second crown quarter its arms, ladies
  bear a lozenge, and realms bear arms that echo their flags. Each people has a roll of arms.
- **Campaign maps**: every war with battles has a campaign map — the belligerents' lands in red and
  blue as they stood, battles numbered in the order fought and coloured by the victor, the war goal
  flagged — with a replay that steps through the war month by month as borders shift and each
  battle appears in turn (tap one to see its battle plan).
- **How a plague spread**: the sim records the month each province first fell sick, so every
  epidemic has a map of its spread — provinces shaded from dark (struck first) to light (struck
  last) over the realms of the day, the realms listed in the order it reached them, and a replay
  of the contagion advancing month by month with its front outlined.
- **The tree of peoples**: a family tree of every people from the first ones to today, and the
  same twelve everyday words (one, two, three, eye, tooth…) followed through each family of tongues,
  changing by regular sound laws as peoples split apart (*p* became *f*; final vowels fell silent…).
- **Realm stories**: every realm's page opens with its life in a few sentences — how it began,
  what it used to be called, how far it grew and under whom, its wars and the bloodiest of them,
  the rulers best remembered, and how it ended (or what it is today).
- **Coin portraits**: every ruler and notable person has a profile struck on a coin (gold for
  empires, silver for kingdoms, bronze otherwise) with a crown, laurel, helmet, mitre or feather
  that fits their role, realm and age.
- **Periods of history**: the History tab names the ages of your world from what actually
  happened (a hegemony, a rivalry of great powers, plague years, a dark age, warring states, a
  long peace) on a coloured timeline; click a period to see the map at that time.
- **Wonders of the world**: every wonder ever built, with the Seven Wonders (the oldest still
  standing) starred, and the lost wonders.
- **Find**: the search box in the Realms tab finds any realm (also by former names), place,
  person, faith, people, dynasty, war or epidemic.
- **The Fall**: a world that lingers in the Space Age for centuries risks a rare collapse (nuclear
  war, a broken climate, a pandemic or a cascading failure). Much of humanity dies, great states
  shatter, knowledge is lost, and the survivors must climb back up the ages over many centuries.
- **What names mean**: every syllable of every language has a meaning, so place, realm and
  personal names can be translated ("Kaxmora — ‘Wolf Hill Town’ in the old Kax tongue"); each
  people's panel lists some of its words.
- **Globe**: the ◍ button shows the world as a turning globe in whatever map mode is on, lit
  by the sun, with the lights of the great cities glowing on the night side. Drag to turn it,
  scroll to zoom, click a land to open it.
- **The news of the year**: a front page for any year (World tab, then ◀ ▶ to leaf through the
  years), written from the chronicle and styled for its age: a scribe's chronicle, a printed
  gazette, a daily paper or a news feed, with obituaries, the world in figures and adverts for
  the newest inventions of the day.
- **Battle plans**: click any battle in a war to see it drawn as a battle plan — the ground it was
  fought on (river, hills, forest, coast), both armies in the arms of their age (chariots and
  slingers, knights and crossbowmen, cannon, tanks and aircraft), the decisive move (a flanking
  charge, a feigned retreat, an ambush from the woods, a failed river crossing, a breakthrough),
  the flight of the beaten, and a short account of the day. Generals' pages list the battles they
  fought, and the world page lists the bloodiest battles of all time.
- **History quiz**: ten questions drawn from your own world's record — who founded a faith, who won a
  war, when a realm fell, what a city used to be called, what a word means in some people's tongue
  or what a place name means — with a score, a title from Wandering Bard to Keeper of the Chronicle,
  links to read more, and your best score remembered.
- **Atlas page**: the map as you are viewing it (any year, any map mode) engraved on a sheet of
  parchment at 3000×2100 pixels, with a title cartouche, a compass rose and a legend of the great
  realms, peoples or faiths set in open sea, and a dedication to the greatest ruler of the age.
- **Time-lapse film**: Settings → *Record a time-lapse of history* films the map from Year 1 to
  today (about half a minute, 1280×720, with the year, age and period of history) and saves it
  as a video file.
- **Music** (Settings, off by default): composed in the browser as you listen and never the
  same twice. The age chooses the instruments and scales (lyres and pentatonic tunes in the Iron
  Age, harps and modes in the Middle Ages, harpsichord, piano, electric piano, then glassy bells
  in the Space Age); the times choose the mood (drums in war, slow minor music in plague years,
  bright keys in golden ages).
- **Ask the chronicler** (hosted copy on claude.ai only): ask questions about your world in the
  Chronicle tab ("Why did the Kax Empire fall?") and Claude answers from the chronicle, looking
  up realms, people, years and entries as it goes; names in the answer are clickable. Each
  question uses your own Claude usage, and the page asks before the first one.
- **Trade traffic**: little ships and caravans travel the trade routes on the live map
  (sail before the Industrial Age, steamers after). Can be switched off in Settings.

## Using it

- **Map**: drag to move, scroll or pinch to zoom, double-click to zoom in. The buttons on the left
  switch map modes: nations, terrain, peoples, faiths, population, development, technology,
  plague, unrest, trade and diplomacy (keys 1–9, 0).
- **Click anything** (a province, a nation, or any underlined name) to inspect it.
- **Chronicle**: the full record of events, searchable and filterable by kind and importance.
- **History**: a written history of every age; the *streams of history* chart (every great power as a
  stream that swells and fades through the centuries); charts; and records (the deadliest war,
  the greatest realm, the longest reign…).
- **Time slider** (bottom): see the map as it was in any past year, or press ▶ to replay history.
- **Follow** a realm to get news about it as it happens.
- **Powers** (optional): send plagues, earthquakes, droughts or a meteor; raise a prophet; stir a
  rebellion; bless or curse a nation; send a genius; start or stop wars; change the climate.
  Every intervention is written into the chronicle. They can be switched off in Settings.
- **Settings**: speed of time, map options, notifications, theme, export a backup / import a save,
  save the map as a picture.

![The chronicle](docs/chronicle.jpg)
![A province and the lives of its people](docs/province.jpg)
![The history of the ages](docs/history.jpg)
![The streams of history](docs/histomap.png)

## For developers

```
npm install        # esbuild + delaunator
npm run build      # bundles src/ into dist/living-world.html (and dist/artifact.html)
npm run dev        # rebuild on every change
npm test           # determinism, exact save/load continuation, invariants
npm run sim -- <seed> <years>   # run a world headless and print its history
node tools/stress.mjs 8 2500    # many worlds, long runs, crash check
node tools/browser-test.mjs     # headless-browser smoke test with screenshots
```

- `src/world/` generates the map (mesh, plates, climate, rivers, biomes, provinces).
- `src/sim/` is the simulation (one step = one month): `sim.js` runs the tick; `nations.js`,
  `people.js`, `war.js`, `disease.js`, `disasters.js`, `society.js` (faith, culture, great people),
  `tech.js`, `trade.js`, `demography.js`, `modern.js` (late history), `powers.js`.
- `src/ui/` is the browser app (`app.js` controller, `map/` renderer, panels, charts).
- `src/persist/` saves to IndexedDB, and to the claude.ai database when hosted there.
- The simulation is deterministic: the same seed gives the same world, and a reloaded save continues
  exactly as if it had never stopped. Saves store only history; the map is rebuilt from the seed,
  so **changes to world generation must be gated on `genVersion`** or old worlds would change shape.

Uses [delaunator](https://github.com/mapbox/delaunator) (ISC licence) for triangulation.
