import geo from './geography.json';

// Background geography in longitude/latitude, extracted and simplified from
// Natural Earth (public domain): country outlines (50m), rivers, reservoirs and
// oblast boundaries (10m). Decoration only; the engine never reads it.

type Ring = [number, number][];

interface Geography {
  countries: Record<string, Ring[]>;
  rivers: Record<string, Ring[]>;
  lakes: Ring[];
  /** Crimea, drawn as Ukrainian land under 2014 occupation. */
  crimea: Ring[];
  oblasts: Ring[];
}

export const GEOGRAPHY = geo as unknown as Geography;

/** Areas held by Russia and its proxies on 23 February 2022 (approximate line of contact). */
export const OCCUPIED_DONBAS: Ring = [
  [39.75, 48.86], [39.4, 48.78], [39.2, 48.74], [38.85, 48.66], [38.62, 48.55], [38.3, 48.43],
  [38.08, 48.37], [37.93, 48.25], [37.78, 48.13], [37.68, 47.98], [37.72, 47.8], [37.9, 47.55],
  [37.85, 47.3], [37.85, 47.08], [38.24, 47.1], [38.32, 47.3], [38.85, 47.85], [39.8, 47.84],
  [39.88, 48.3], [40.2, 48.58], [40.05, 48.85],
];

export const RIVER_LABELS: { name: string; lon: number; lat: number; rotate?: number }[] = [
  { name: 'Dnipro', lon: 30.75, lat: 50.95, rotate: 80 },
  { name: 'Dnipro', lon: 34.0, lat: 48.85, rotate: 25 },
  { name: 'Siverskyi Donets', lon: 37.95, lat: 49.18, rotate: -20 },
  { name: 'Southern Bug', lon: 31.1, lat: 47.95, rotate: 60 },
  { name: 'Dniester', lon: 29.2, lat: 47.2, rotate: 55 },
  { name: 'Desna', lon: 32.2, lat: 51.55, rotate: -10 },
];

export const SEA_LABELS = [
  { name: 'Black Sea', lon: 31.5, lat: 45.0 },
  { name: 'Sea of Azov', lon: 36.6, lat: 46.25 },
];

/** Neighbouring countries (drawn greyed out) and, with `region`, labelled areas of Ukraine. */
export const COUNTRY_LABELS: { name: string; lon: number; lat: number; region?: boolean }[] = [
  { name: 'BELARUS', lon: 27.3, lat: 52.45 },
  { name: 'RUSSIA', lon: 38.5, lat: 51.6 },
  { name: 'RUSSIA', lon: 40.6, lat: 47.9 },
  { name: 'POLAND', lon: 22.8, lat: 51.4 },
  { name: 'MOLDOVA', lon: 28.5, lat: 47.3 },
  { name: 'ROMANIA', lon: 26.5, lat: 46.3 },
  { name: 'CRIMEA', lon: 34.2, lat: 45.25, region: true },
];
