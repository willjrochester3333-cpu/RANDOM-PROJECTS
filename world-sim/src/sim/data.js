// Static simulation data: eras, technologies, governments, traits, disease kinds.

export const ERAS = [
  { name: 'Iron Age', short: 'Iron', color: '#9a7b5b' },
  { name: 'Classical Age', short: 'Classical', color: '#b08d57' },
  { name: 'Age of Faith', short: 'Faith', color: '#8a6d9e' },
  { name: 'High Middle Ages', short: 'Medieval', color: '#7a8a5a' },
  { name: 'Renaissance', short: 'Renaissance', color: '#c0874f' },
  { name: 'Age of Enlightenment', short: 'Enlightenment', color: '#5f8fb0' },
  { name: 'Industrial Age', short: 'Industrial', color: '#7a6f66' },
  { name: 'Machine Age', short: 'Machine', color: '#8c6a4a' },
  { name: 'Atomic Age', short: 'Atomic', color: '#5a9a7a' },
  { name: 'Information Age', short: 'Information', color: '#4a8ac0' },
  { name: 'Space Age', short: 'Space', color: '#7a5ac0' },
];

// effects: agri (K multiplier), mil (military multiplier), admin (+capacity), naval (sea range in cells),
// med (disease mortality multiplier), sanit (transmission multiplier), research (multiplier),
// trade (multiplier), urban (+urbanisation), speed (+army moves), fort (+fort level), unlock (flags)
const T = (key, name, era, req, fx, desc) => ({ key, name, era, req, fx, desc });
export const TECHS = [
  // ---- Iron Age (starting knowledge) ----
  T('agriculture', 'Agriculture', 0, [], { agri: 1 }, 'Settled farming of grains and pulses.'),
  T('bronze', 'Bronze Working', 0, [], { mil: 1.05 }, 'Alloying copper and tin for tools and weapons.'),
  T('husbandry', 'Animal Husbandry', 0, [], { agri: 1.05 }, 'Herding and breeding of livestock.'),
  T('iron', 'Iron Working', 0, ['bronze'], { mil: 1.15, agri: 1.05 }, 'Smelting iron: cheap, strong tools and blades for all.'),
  T('masonry', 'Masonry', 0, [], { fort: 1 }, 'Dressed stone walls and monuments.'),
  T('sailing', 'Coastal Sailing', 0, [], { naval: 14 }, 'Boats that hug the shore.'),
  T('horseback', 'Horseback Riding', 0, ['husbandry'], { mil: 1.05, speed: 0.2 }, 'Riding horses to war and trade.'),
  T('writing', 'Writing', 0, [], { admin: 2, research: 1.2 }, 'Recording laws, debts and stories.'),
  // ---- Classical ----
  T('currency', 'Coinage', 1, ['writing', 'bronze'], { trade: 1.2, admin: 1 }, 'Minted coins ease taxation and trade.'),
  T('mathematics', 'Mathematics', 1, ['writing'], { research: 1.1 }, 'Geometry, arithmetic and measurement.'),
  T('philosophy', 'Philosophy', 1, ['mathematics'], { research: 1.15, stab: 3 }, 'Schools of thought question the world.'),
  T('roads', 'Road Building', 1, ['masonry'], { speed: 0.4, admin: 2 }, 'Paved roads bind provinces to the capital.'),
  T('engineering', 'Engineering', 1, ['roads', 'mathematics'], { urban: 0.02, sanit: 0.92 }, 'Aqueducts, bridges and great works.'),
  T('law', 'Codified Law', 1, ['writing'], { admin: 2, stab: 4 }, 'Written law codes and courts.'),
  T('siege', 'Siege Engines', 1, ['mathematics', 'iron'], { mil: 1.1, siege: 1.3 }, 'Catapults and rams to breach walls.'),
  T('irrigation', 'Irrigation & Iron Plough', 1, ['iron', 'agriculture'], { agri: 1.25 }, 'Canals and iron ploughshares widen the fields.'),
  T('galleys', 'Galley Warfare', 1, ['sailing'], { naval: 22 }, 'Oared warships and sturdier hulls.'),
  T('herbalism', 'Herbal Medicine', 1, ['writing'], { med: 0.93 }, 'Physicians catalogue healing herbs.'),
  T('astronomy', 'Astronomy', 1, ['mathematics'], { research: 1.05, naval: 4 }, 'Charting the stars for calendars and navigation.'),
  // ---- Age of Faith ----
  T('stirrup', 'Stirrup & Heavy Cavalry', 2, ['horseback', 'iron'], { mil: 1.15 }, 'Armoured riders dominate the battlefield.'),
  T('heavyplough', 'Heavy Plough', 2, ['irrigation'], { agri: 1.2 }, 'Turning heavy, rich soils.'),
  T('watermill', 'Watermills', 2, ['engineering'], { agri: 1.05, research: 1.05 }, 'Harnessing rivers for grinding and work.'),
  T('feudalism', 'Feudal Administration', 2, ['law'], { admin: 3 }, 'Vassals and fiefs govern distant lands.'),
  T('paper', 'Paper', 2, ['writing'], { research: 1.1 }, 'Cheap writing material spreads learning.'),
  T('castles', 'Castles', 2, ['siege', 'masonry'], { fort: 1 }, 'Stone keeps that can hold for months.'),
  T('lateen', 'Lateen Sail', 2, ['galleys', 'astronomy'], { naval: 30 }, 'Sailing into the wind.'),
  T('scholasticism', 'Scholasticism', 2, ['philosophy', 'paper'], { research: 1.1 }, 'Monasteries and academies preserve knowledge.'),
  // ---- High Middle Ages ----
  T('rotation', 'Three-Field Rotation', 3, ['heavyplough'], { agri: 1.25 }, 'Resting fields in rotation boosts harvests.'),
  T('windmill', 'Windmills', 3, ['watermill'], { agri: 1.05 }, 'Wind power for grinding and draining.'),
  T('compass', 'Magnetic Compass', 3, ['lateen'], { naval: 45 }, 'Navigation out of sight of land.'),
  T('banking', 'Banking', 3, ['currency', 'paper'], { trade: 1.25, admin: 1 }, 'Letters of credit and lending houses.'),
  T('universities', 'Universities', 3, ['scholasticism'], { research: 1.2 }, 'Chartered centres of learning.'),
  T('gunpowder', 'Gunpowder', 3, ['paper', 'siege'], { mil: 1.2, siege: 1.3 }, 'Black powder changes war forever.'),
  T('infantry', 'Professional Infantry', 3, ['feudalism'], { mil: 1.1 }, 'Disciplined pikemen and archers.'),
  T('guilds', 'Guilds', 3, ['banking'], { urban: 0.02, trade: 1.1 }, 'Craftsmen organise in powerful guilds.'),
  T('quarantine', 'Quarantine', 3, ['universities'], { sanit: 0.85 }, 'Isolating the sick to stop contagion.'),
  // ---- Renaissance ----
  T('printing', 'Printing Press', 4, ['universities', 'paper'], { research: 1.3 }, 'Books by the thousand.'),
  T('firearms', 'Firearms & Cannon', 4, ['gunpowder'], { mil: 1.3, siege: 1.5 }, 'Arquebuses and siege guns.'),
  T('caravel', 'Ocean-going Ships', 4, ['compass'], { naval: 95 }, 'Ships that can cross open oceans.'),
  T('cartography', 'Cartography', 4, ['printing', 'compass'], { naval: 20, admin: 1 }, 'Accurate maps of the known world.'),
  T('starforts', 'Star Forts', 4, ['firearms'], { fort: 1 }, 'Angled bastions defy cannon.'),
  T('anatomy', 'Anatomy', 4, ['printing'], { med: 0.9 }, 'Dissection reveals the body.'),
  T('bookkeeping', 'Double-Entry Bookkeeping', 4, ['banking'], { trade: 1.1, admin: 2 }, 'Merchants keep exact accounts.'),
  // ---- Enlightenment ----
  T('science', 'Scientific Method', 5, ['printing', 'anatomy'], { research: 1.35 }, 'Experiment and observation.'),
  T('jointstock', 'Joint-Stock Companies', 5, ['bookkeeping', 'caravel'], { trade: 1.3 }, 'Shared risk funds distant ventures.'),
  T('muskets', 'Flintlock & Bayonet', 5, ['firearms'], { mil: 1.3 }, 'Massed musketry.'),
  T('agrirevolution', 'Agricultural Revolution', 5, ['rotation', 'science'], { agri: 1.5 }, 'Selective breeding and new crops.'),
  T('enlightenment', 'Enlightenment Ideals', 5, ['science'], { research: 1.1, unlock: 'revolution' }, 'Liberty, reason and the rights of citizens.'),
  T('inoculation', 'Inoculation', 5, ['anatomy', 'science'], { med: 0.85 }, 'Deliberate mild infection grants immunity.'),
  T('shipofline', 'Ships of the Line', 5, ['caravel'], { naval: 140, mil: 1.05 }, 'Floating fortresses rule the seas.'),
  T('bureaucracy', 'Modern Bureaucracy', 5, ['bookkeeping', 'enlightenment'], { admin: 4 }, 'Professional civil servants.'),
  // ---- Industrial ----
  T('steam', 'Steam Engine', 6, ['science'], { research: 1.1, urban: 0.05, unlock: 'industry' }, 'Coal and steam power a new world.'),
  T('railways', 'Railways', 6, ['steam'], { speed: 1, admin: 4, agri: 1.15 }, 'Iron roads shrink continents.'),
  T('factories', 'Mechanised Industry', 6, ['steam'], { urban: 0.1, mil: 1.2, trade: 1.2 }, 'Factories and mass manufacture.'),
  T('rifling', 'Rifled Weapons', 6, ['muskets', 'factories'], { mil: 1.5 }, 'Accurate, deadly rifles and artillery.'),
  T('telegraph', 'Telegraph', 6, ['steam', 'science'], { admin: 6 }, 'Instant messages across nations.'),
  T('germtheory', 'Germ Theory', 6, ['inoculation', 'science'], { med: 0.6, sanit: 0.6 }, 'Microbes cause disease; sanitation saves millions.'),
  T('steel', 'Steel', 6, ['factories'], { mil: 1.1 }, 'Cheap steel for rails, ships and guns.'),
  T('steamships', 'Steamships', 6, ['steam', 'shipofline'], { naval: 400 }, 'Iron ships that need no wind.'),
  T('masspolitics', 'Mass Politics', 6, ['enlightenment', 'printing'], { unlock: 'ideology' }, 'Nationalism, socialism and liberalism.'),
  // ---- Machine Age ----
  T('electricity', 'Electricity', 7, ['telegraph'], { research: 1.2, urban: 0.05 }, 'Electric light and power.'),
  T('combustion', 'Internal Combustion', 7, ['steel'], { speed: 1, mil: 1.2 }, 'Motor vehicles and tanks.'),
  T('fertilizer', 'Chemical Fertilisers', 7, ['factories', 'germtheory'], { agri: 2 }, 'Synthetic nitrogen feeds billions.'),
  T('flight', 'Powered Flight', 7, ['combustion'], { mil: 1.1 }, 'Aeroplanes take to the sky.'),
  T('radio', 'Radio', 7, ['electricity'], { admin: 4 }, 'Broadcasts reach every home.'),
  T('machineguns', 'Automatic Weapons', 7, ['rifling', 'steel'], { mil: 1.4 }, 'Machine guns make war a slaughter.'),
  T('antibiotics', 'Antibiotics', 7, ['germtheory', 'electricity'], { med: 0.45 }, 'Miracle drugs cure infections.'),
  T('massproduction', 'Mass Production', 7, ['electricity', 'combustion'], { urban: 0.1, trade: 1.2 }, 'Assembly lines and consumer goods.'),
  // ---- Atomic ----
  T('fission', 'Nuclear Fission', 8, ['electricity', 'radio'], { unlock: 'nukes' }, 'Splitting the atom: power and annihilation.'),
  T('rocketry', 'Rocketry', 8, ['flight'], { mil: 1.1 }, 'Rockets reach the edge of space.'),
  T('computers', 'Computers', 8, ['electricity', 'radio'], { research: 1.4 }, 'Electronic thinking machines.'),
  T('greenrevolution', 'Green Revolution', 8, ['fertilizer'], { agri: 2.2 }, 'High-yield crops end most famines.'),
  T('jets', 'Jet Engines', 8, ['flight'], { mil: 1.3, speed: 1 }, 'Jet aircraft and air travel.'),
  T('vaccines', 'Mass Vaccination', 8, ['antibiotics'], { med: 0.5, sanit: 0.7 }, 'Vaccines eradicate ancient plagues.'),
  T('television', 'Television', 8, ['radio'], { admin: 3 }, 'Moving pictures in every home.'),
  // ---- Information ----
  T('satellites', 'Satellites', 9, ['rocketry', 'computers'], { admin: 4, unlock: 'orbit' }, 'Machines circle the world.'),
  T('internet', 'Global Network', 9, ['computers', 'satellites'], { research: 1.3, admin: 6, trade: 1.3 }, 'All knowledge, instantly shared.'),
  T('genetics', 'Genetic Engineering', 9, ['computers', 'vaccines'], { agri: 1.4, med: 0.7 }, 'Rewriting the code of life.'),
  T('renewables', 'Renewable Energy', 9, ['computers'], { unlock: 'green' }, 'Sun and wind replace coal and oil.'),
  T('precision', 'Precision Weapons', 9, ['computers', 'jets'], { mil: 1.6 }, 'Guided munitions strike anywhere.'),
  // ---- Space ----
  T('ai', 'Artificial Intelligence', 10, ['internet'], { research: 1.6 }, 'Minds of silicon join the human ones.'),
  T('fusion', 'Fusion Power', 10, ['ai', 'renewables'], { agri: 1.2, urban: 0.05 }, 'The power of the stars, harnessed.'),
  T('spacecolonies', 'Space Colonisation', 10, ['fusion', 'satellites'], { unlock: 'space' }, 'Settlements on other worlds.'),
  T('longevity', 'Longevity Medicine', 10, ['genetics', 'ai'], { med: 0.5 }, 'Lifespans stretch past a century.'),
  T('starships', 'Interstellar Arks', 10, ['spacecolonies', 'longevity'], { unlock: 'stars' }, 'Generation ships set out for the stars.'),
];
export const TECH_INDEX = Object.fromEntries(TECHS.map((t, i) => [t.key, i]));
for (const t of TECHS) t.reqIdx = t.req.map((k) => TECH_INDEX[k]);
export const TECHS_BY_ERA = ERAS.map((_, e) => TECHS.map((t, i) => (t.era === e ? i : -1)).filter((i) => i >= 0));

// ---- governments ----------------------------------------------------------
export const GOVS = {
  tribe: { name: 'Tribal Confederation', titles: ['Chief', 'Chieftess'], forms: ['{X} Tribes', 'Tribes of {X}'], succ: 'elective', aggr: 1.1, admin: 3, research: 0.55, stab: 0, era: 0 },
  chiefdom: { name: 'Chiefdom', titles: ['High Chief', 'High Chieftess'], forms: ['Chiefdom of {X}', '{X} Chiefdom'], succ: 'hereditary', aggr: 1.15, admin: 4, research: 0.7, stab: 0, era: 0 },
  kingdom: { name: 'Monarchy', titles: ['King', 'Queen'], forms: ['Kingdom of {X}', '{L}'], succ: 'hereditary', aggr: 1.0, admin: 8, research: 1, stab: 5, era: 0 },
  empire: { name: 'Empire', titles: ['Emperor', 'Empress'], forms: ['{A} Empire', 'Empire of {X}'], succ: 'hereditary', aggr: 1.15, admin: 12, research: 1, stab: 0, era: 0 },
  citystate: { name: 'City-State', titles: ['Archon', 'Archon'], forms: ['City of {X}', 'Free City of {X}'], succ: 'elective', term: 8, aggr: 0.7, admin: 3, research: 1.35, trade: 1.4, stab: 5, era: 0 },
  republic: { name: 'Republic', titles: ['Consul', 'Consul'], forms: ['Republic of {X}', '{A} Republic'], succ: 'elective', term: 10, aggr: 0.85, admin: 9, research: 1.2, stab: 5, era: 1 },
  merchant: { name: 'Merchant Republic', titles: ['Doge', 'Dogaressa'], forms: ['Most Serene Republic of {X}', '{A} Merchant Republic'], succ: 'elective', term: 12, aggr: 0.7, admin: 6, research: 1.2, trade: 1.5, stab: 5, era: 3 },
  theocracy: { name: 'Theocracy', titles: ['High Priest', 'High Priestess'], forms: ['Holy State of {X}', 'Theocracy of {X}'], succ: 'elective', term: 0, aggr: 1.1, admin: 7, research: 0.85, stab: 8, era: 1 },
  horde: { name: 'Horde', titles: ['Khan', 'Khatun'], forms: ['{A} Horde', 'Great Horde of {X}'], succ: 'elective', aggr: 1.9, admin: 5, research: 0.5, stab: -5, era: 0 },
  constitutional: { name: 'Constitutional Monarchy', titles: ['King', 'Queen'], forms: ['Kingdom of {X}', 'United Kingdom of {X}'], succ: 'hereditary', aggr: 0.8, admin: 14, research: 1.3, stab: 10, era: 5 },
  democracy: { name: 'Democracy', titles: ['President', 'President'], forms: ['Republic of {X}', 'Commonwealth of {X}', '{A} Federation'], succ: 'elective', term: 5, aggr: 0.55, admin: 18, research: 1.35, stab: 10, era: 5 },
  dictatorship: { name: 'Dictatorship', titles: ['Supreme Leader', 'Supreme Leader'], forms: ['{A} State', 'National Republic of {X}'], succ: 'coup', aggr: 1.5, admin: 13, research: 1.0, stab: -5, era: 6 },
  socialist: { name: 'Socialist State', titles: ['Chairman', 'Chairwoman'], forms: ["People's Republic of {X}", '{A} Socialist Union'], succ: 'party', term: 0, aggr: 1.1, admin: 16, research: 1.15, stab: 0, era: 6 },
  junta: { name: 'Military Junta', titles: ['General', 'General'], forms: ['{A} Military Government', 'Directorate of {X}'], succ: 'coup', aggr: 1.4, admin: 10, research: 0.9, stab: -10, era: 5 },
};

// ---- character traits ------------------------------------------------------
export const TRAITS = {
  brave: { name: 'Brave', opp: 'craven', aggr: 1.15, mil: 2 },
  craven: { name: 'Craven', opp: 'brave', aggr: 0.7, mil: -2 },
  ambitious: { name: 'Ambitious', opp: 'content', aggr: 1.45, adm: 1 },
  content: { name: 'Content', opp: 'ambitious', aggr: 0.6 },
  cruel: { name: 'Cruel', opp: 'kind', aggr: 1.2, unrest: 4 },
  kind: { name: 'Kind', opp: 'cruel', unrest: -3, stab: 3 },
  wise: { name: 'Wise', opp: 'foolish', lrn: 3, adm: 1 },
  foolish: { name: 'Foolish', opp: 'wise', lrn: -3, adm: -2, dip: -1 },
  pious: { name: 'Pious', opp: 'cynical', zeal: 1.6 },
  cynical: { name: 'Cynical', opp: 'pious', zeal: 0.5 },
  just: { name: 'Just', opp: 'arbitrary', unrest: -4, stab: 4 },
  arbitrary: { name: 'Arbitrary', opp: 'just', unrest: 4 },
  diligent: { name: 'Diligent', opp: 'lazy', adm: 2 },
  lazy: { name: 'Lazy', opp: 'diligent', adm: -2 },
  charismatic: { name: 'Charismatic', dip: 3, stab: 3 },
  paranoid: { name: 'Paranoid', stab: -3, unrest: 2 },
  genius: { name: 'Genius', lrn: 4, adm: 1, rare: true },
  sickly: { name: 'Sickly', health: 2.0 },
  robust: { name: 'Robust', health: 0.6, mil: 1 },
  greedy: { name: 'Greedy', unrest: 2, gold: 1.15 },
  builder: { name: 'Builder', adm: 1, build: 2 },
  zealot: { name: 'Zealot', zeal: 2.2, aggr: 1.15 },
  tolerant: { name: 'Tolerant', zeal: 0.4, unrest: -2 },
  strategist: { name: 'Strategist', mil: 3, rare: true },
  peaceful: { name: 'Peace-loving', aggr: 0.5, opp: 'warlike' },
  warlike: { name: 'Warlike', aggr: 1.6, mil: 1, opp: 'peaceful' },
};
export const TRAIT_KEYS = Object.keys(TRAITS);

// ---- diseases ------------------------------------------------------------------
// beta: transmission per month, gamma: recovery rate per month, cfr: case fatality,
// warm: prefers warm climates, wane: immunity loss per month
export const DISEASE_KINDS = [
  { kind: 'plague', names: ['Death', 'Plague', 'Pestilence', 'Mortality'], beta: [1.15, 1.6], gamma: [0.7, 0.9], cfr: [0.15, 0.38], wane: 0.004, warm: 0, weight: 0.8 },
  { kind: 'pox', names: ['Pox', 'Spotted Plague', 'Blight'], beta: [1.2, 1.7], gamma: [0.8, 1.0], cfr: [0.07, 0.18], wane: 0.001, warm: 0, weight: 1.1 },
  { kind: 'fever', names: ['Fever', 'Ague', 'Burning Sickness'], beta: [1.0, 1.4], gamma: [0.6, 0.9], cfr: [0.03, 0.1], wane: 0.006, warm: 1, weight: 1.3 },
  { kind: 'flux', names: ['Flux', 'Cholera', 'Wasting'], beta: [1.05, 1.45], gamma: [0.8, 1.0], cfr: [0.04, 0.12], wane: 0.01, warm: 0.5, weight: 1.1 },
  { kind: 'cough', names: ['Cough', 'Influenza', 'Grippe', 'Sweating Sickness'], beta: [1.5, 2.1], gamma: [0.9, 1.0], cfr: [0.01, 0.05], wane: 0.012, warm: 0, weight: 1.5 },
];
export const DISEASE_ADJ = ['Black', 'Grey', 'Red', 'Pale', 'Yellow', 'White', 'Weeping', 'Bloody', 'Great', 'Burning', 'Silent', 'Crimson', 'Ashen', 'Blue', 'Purple', 'Shivering', 'Sweating', 'Creeping', 'Laughing', 'Withering'];

export const MONTHS = ['Deepwinter', 'Thawmonth', 'Seedtime', 'Rainmonth', 'Bloomtide', 'Highsun', 'Goldmonth', 'Harvest', 'Reaping', 'Leaffall', 'Frostmonth', 'Longnight'];
export const DAYS_PER_MONTH = 30;
