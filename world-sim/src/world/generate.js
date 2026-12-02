// World generation pipeline. Deterministic: same seed + params => same world.
import { RNG } from '../core/rng.js';
import { buildMesh } from './mesh.js';
import { generateTerrain } from './terrain.js';
import { generateClimate } from './climate.js';
import { generateHydrology } from './hydrology.js';
import { classifyBiomes } from './biomes.js';
import { generateProvinces } from './provinces.js';

export const WORLD_SIZES = {
  small: { cells: 7000, provinceSize: 12 },
  medium: { cells: 12000, provinceSize: 13 },
  large: { cells: 20000, provinceSize: 15 },
};

export const DEFAULT_GEN_PARAMS = {
  size: 'medium',
  landFraction: 0.4,
  W: 2000,
  H: 1000,
};

// IMPORTANT: saved worlds are rebuilt from (seed, params). Any change to the generator that alters
// its output must be gated on params.genVersion so existing worlds still regenerate identically.
export const GEN_VERSION = 1;

export function generateWorld(seed, params = {}) {
  const p = { ...DEFAULT_GEN_PARAMS, ...params };
  const sz = WORLD_SIZES[p.size] || WORLD_SIZES.medium;
  const gp = { ...p, provinceSize: p.provinceSize ?? sz.provinceSize };
  const timings = {};
  const t0 = now();
  const rng = new RNG('world:' + seed);
  const mesh = buildMesh(rng.fork('mesh'), p.W, p.H, sz.cells);
  timings.mesh = now() - t0;
  const terrain = generateTerrain(mesh, rng.fork('terrain'), gp);
  timings.terrain = now() - t0;
  const climate = generateClimate(mesh, terrain, rng.fork('climate'), gp);
  timings.climate = now() - t0;
  const hydro = generateHydrology(mesh, terrain, climate, rng.fork('hydro'), gp);
  timings.hydro = now() - t0;
  const { biome } = classifyBiomes(mesh, terrain, climate, hydro, rng.fork('biome'));
  timings.biome = now() - t0;
  const pv = generateProvinces(mesh, terrain, climate, hydro, biome, rng.fork('prov'), gp);
  timings.provinces = now() - t0;
  return {
    seed: String(seed),
    params: p,
    W: p.W, H: p.H,
    mesh, terrain, climate, hydro, biome,
    cellProv: pv.prov,
    isLand: pv.isLand,
    isCoast: pv.isCoast,
    hab: pv.hab,
    provinces: pv.provinces,
    landCount: pv.landCount,
    timings,
  };
}

function now() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
