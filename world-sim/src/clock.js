// World clock: maps real time to world time.
// A "living" world is tied to the real clock (default 1 real day = 10 world years),
// so it keeps aging while the page is closed and catches up on the next visit.
// A "sandbox" world only runs while open, at whatever speed you choose.

export const MS_PER_DAY = 86400000;
export const RATE_PRESETS = [
  { rate: 1, label: '1 year / day' },
  { rate: 10, label: '10 years / day (default)' },
  { rate: 50, label: '50 years / day' },
  { rate: 240, label: '10 years / hour' },
  { rate: 2400, label: '100 years / hour' },
];
export const SANDBOX_SPEEDS = [
  { mpd: 0, label: 'Paused' },
  { mpd: 1 * 60 * 60 * 24, label: '1 month / sec' }, // months per real day
  { mpd: 12 * 60 * 60 * 24, label: '1 year / sec' },
  { mpd: 120 * 60 * 60 * 24, label: '10 years / sec' },
  { mpd: 1200 * 60 * 60 * 24, label: 'Max speed' },
];

/** months per real millisecond for a rate given in world-years per real day */
export const monthsPerMs = (yearsPerDay) => (yearsPerDay * 12) / MS_PER_DAY;

export function makeClock(now, startMonths, yearsPerDay) {
  return { segments: [{ real: now, months: startMonths, rate: yearsPerDay }] };
}

export function currentRate(clock) {
  return clock.segments[clock.segments.length - 1].rate;
}

/** fractional world months at a real timestamp */
export function monthsAt(clock, realMs) {
  const seg = clock.segments[clock.segments.length - 1];
  return seg.months + Math.max(0, realMs - seg.real) * monthsPerMs(seg.rate);
}

export function setRate(clock, realMs, yearsPerDay) {
  const m = monthsAt(clock, realMs);
  clock.segments.push({ real: realMs, months: m, rate: yearsPerDay });
  if (clock.segments.length > 50) clock.segments.splice(0, clock.segments.length - 50);
}

/** re-anchor so that world time `months` corresponds to `realMs` (used by sandbox worlds and when a catch-up is capped) */
export function anchor(clock, realMs, months) {
  const rate = currentRate(clock);
  clock.segments.push({ real: realMs, months, rate });
  if (clock.segments.length > 50) clock.segments.splice(0, clock.segments.length - 50);
}

/** human readable "x years y months" */
export function describeSpan(months) {
  const y = Math.floor(months / 12), m = Math.round(months % 12);
  if (y === 0) return `${m} month${m === 1 ? '' : 's'}`;
  if (m === 0 || y >= 20) return `${y.toLocaleString('en-US')} year${y === 1 ? '' : 's'}`;
  return `${y} year${y === 1 ? '' : 's'} ${m} month${m === 1 ? '' : 's'}`;
}

export function describeReal(ms) {
  const s = ms / 1000;
  if (s < 90) return `${Math.round(s)} seconds`;
  const m = s / 60;
  if (m < 90) return `${Math.round(m)} minutes`;
  const h = m / 60;
  if (h < 36) return `${h.toFixed(h < 10 ? 1 : 0)} hours`;
  const d = h / 24;
  return `${d.toFixed(d < 10 ? 1 : 0)} days`;
}
