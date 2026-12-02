// Biome classification (Whittaker-style: mean temperature x annual rainfall)
// and the gameplay properties each biome has.

export const BIOMES = [
  /* 0 */ { key: 'ocean', name: 'Ocean', color: [44, 82, 120], fert: 0, move: 9, def: 1, water: true },
  /* 1 */ { key: 'lake', name: 'Lake', color: [70, 120, 150], fert: 0, move: 9, def: 1, water: true },
  /* 2 */ { key: 'ice', name: 'Ice Sheet', color: [236, 240, 244], fert: 0, move: 4, def: 1.3 },
  /* 3 */ { key: 'tundra', name: 'Tundra', color: [168, 170, 148], fert: 0.04, move: 2, def: 1.1 },
  /* 4 */ { key: 'taiga', name: 'Boreal Forest', color: [86, 112, 84], fert: 0.22, move: 2.1, def: 1.3 },
  /* 5 */ { key: 'steppe', name: 'Steppe', color: [190, 184, 124], fert: 0.42, move: 1, def: 0.9 },
  /* 6 */ { key: 'grassland', name: 'Grassland', color: [148, 172, 96], fert: 0.95, move: 1, def: 1 },
  /* 7 */ { key: 'forest', name: 'Temperate Forest', color: [86, 134, 72], fert: 0.75, move: 1.7, def: 1.3 },
  /* 8 */ { key: 'wetforest', name: 'Temperate Rainforest', color: [62, 116, 78], fert: 0.5, move: 2.1, def: 1.4 },
  /* 9 */ { key: 'mediterranean', name: 'Mediterranean Scrub', color: [174, 168, 108], fert: 0.72, move: 1.2, def: 1.1 },
  /* 10 */ { key: 'desert', name: 'Desert', color: [222, 202, 150], fert: 0.03, move: 1.9, def: 1 },
  /* 11 */ { key: 'colddesert', name: 'Cold Desert', color: [192, 182, 152], fert: 0.04, move: 1.8, def: 1 },
  /* 12 */ { key: 'savanna', name: 'Savanna', color: [192, 180, 96], fert: 0.55, move: 1.1, def: 1 },
  /* 13 */ { key: 'dryforest', name: 'Tropical Dry Forest', color: [128, 150, 72], fert: 0.55, move: 1.6, def: 1.2 },
  /* 14 */ { key: 'jungle', name: 'Tropical Rainforest', color: [46, 108, 58], fert: 0.32, move: 2.8, def: 1.5 },
  /* 15 */ { key: 'wetland', name: 'Wetlands', color: [96, 128, 108], fert: 0.45, move: 2.6, def: 1.4 },
  /* 16 */ { key: 'mountain', name: 'Mountains', color: [142, 132, 120], fert: 0.1, move: 3.2, def: 1.8 },
  /* 17 */ { key: 'alpine', name: 'High Peaks', color: [226, 228, 232], fert: 0, move: 5, def: 2.2 },
];
export const BIOME = Object.fromEntries(BIOMES.map((b, i) => [b.key, i]));

export function classifyBiomes(mesh, terrain, climate, hydro, rng) {
  const { n } = mesh;
  const { elev } = terrain;
  const { temp, precip } = climate;
  const biome = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const e = elev[i];
    if (e <= 0) { biome[i] = BIOME.ocean; continue; }
    if (hydro.isLake[i]) { biome[i] = BIOME.lake; continue; }
    const T = temp[i], P = precip[i];
    let b;
    if (e > 0.87 || (e > 0.7 && T < -7)) b = BIOME.alpine;
    else if (e > 0.7) b = BIOME.mountain;
    else if (T < -9) b = BIOME.ice;
    else if (T < -3) b = BIOME.tundra;
    else if (T < 3) b = P < 160 ? BIOME.tundra : BIOME.taiga;
    else if (T < 10) {
      if (P < 200) b = BIOME.colddesert;
      else if (P < 430) b = BIOME.steppe;
      else if (P < 650) b = BIOME.grassland;
      else if (T < 6) b = BIOME.taiga;
      else b = P > 1900 ? BIOME.wetforest : BIOME.forest;
    } else if (T < 20) {
      if (P < 240) b = T > 14 ? BIOME.desert : BIOME.colddesert;
      else if (P < 480) b = T > 14 ? BIOME.mediterranean : BIOME.steppe;
      else if (P < 820) b = BIOME.grassland;
      else if (P < 2100) b = BIOME.forest;
      else b = BIOME.wetforest;
    } else {
      if (P < 300) b = BIOME.desert;
      else if (P < 950) b = BIOME.savanna;
      else if (P < 1800) b = BIOME.dryforest;
      else b = BIOME.jungle;
    }
    // wetlands on low, wet river land
    if (e < 0.07 && hydro.isRiver[i] && P > 650 && T > 0 && b !== BIOME.desert && rng.chance(0.45)) b = BIOME.wetland;
    biome[i] = b;
  }
  return { biome };
}
