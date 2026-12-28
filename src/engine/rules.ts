// Tunable rule constants. Balance changes should mostly happen here.
import type { UnitType, Weather } from './types';

export const LAST_DAY = 14;
export const STACK_LIMIT = 3;
export const RU_SUPPLY_RANGE = 7; // edges from a Russian depot
export const AIRDROP_RANGE = 4; // edges an air assault can jump
export const AIRFIELD_DROP_RANGE = 6; // edges an air assault can jump onto an airfield
export const WESTERN_AID_DAY = 6;
/**
 * Western support: a track from 0 to `max` (see support.ts). Ukrainian cities
 * outside the Donbas move it when they change hands; a day without losing one
 * wins some back.
 */
export const SUPPORT = {
  max: 10,
  start: 6,
  /** Points lost when a city falls, and won back when it is retaken. */
  city: 1,
  majorCity: 2,
  /** Most support can fall in one day, however many cities go: the shock of the first days does not sink it. */
  dailyFall: 2,
  /** Points gained at dusk of a day on which no such city fell. */
  quietDay: 1,
  /** Points gained at dusk of a day on which a Russian unit was destroyed. */
  victoryDay: 1,
  /** Lowest support for each level; below waveringFrom it is fading. */
  strongFrom: 8,
  steadyFrom: 5,
  waveringFrom: 3,
  /** From this day, each dawn's aid gives worn-down units this many steps back in all. */
  aidFirstDay: 4,
  aid: { strong: 3, steady: 2, wavering: 0, fading: 0 },
  /** Ukrainian actions a day gained or lost. */
  actions: { strong: 1, steady: 0, wavering: 0, fading: -1 },
  /** From this day the pre-war ammunition runs out: below steady support, Russian attacks shift this many columns. */
  shortageFirstDay: 4,
  shortageColumns: 1,
  /** Steps a scheduled brigade is short of when support is below steady. */
  brigadeShortfall: 1,
};
export const INITIATIVE_DRIFT_DAYS = [4, 8, 11];
/**
 * Spending initiative: the side holding it may give up one step (the track
 * moves one step toward the enemy, so tomorrow it has one action fewer) to
 * push an attack (+columns) or to seize the moment (act twice in a row).
 */
export const INITIATIVE_PUSH_COLUMNS = 1;
/** Opening strike: extra Russian actions on day 1 only, the planned invasion's first blow. */
export const OPENING_STRIKE_ACTIONS = 2;

// Russian Logistics pool. Attacks on targets further than LOGISTICS_FREE_RANGE
// roads from a Russian depot cost points; beyond LOGISTICS_FAR_RANGE they cost double.
export const LOGISTICS_START = 8;
export const LOGISTICS_DAILY = 3;
export const LOGISTICS_MAX = 8;
export const LOGISTICS_FREE_RANGE = 1;
export const LOGISTICS_FAR_RANGE = 4;
/** Bridges Ukraine can blow in a game, from DEMOLITION_FIRST_DAY on (day 1 is the surprise). */
export const DEMOLITION_CHARGES = 3;
export const DEMOLITION_FIRST_DAY = 2;
/** Fog of war: how many roads out each side can see. Russia's air reconnaissance sees further in clear weather. */
export const SIGHT_RANGE = 1;
export const RU_AIR_RECON_RANGE = 2;
/** Defence multiplier for out-of-supply defenders (encircled pockets wither). */
export const ENCIRCLED_DEFENCE = 0.5;
/** Logistics points a pontoon bridge costs Russian engineers. */
export const REPAIR_COST = 1;
/**
 * Digging in takes a full day: units ordered to dig in on day N are dug in
 * from dusk of day N + DIG_IN_DAYS, if they have not moved or attacked since.
 */
export const DIG_IN_DAYS = 1;
/** MP a dug-in unit loses on the move that takes it out of its trenches. */
export const DUG_IN_MOVE_PENALTY = 1;
/**
 * Free hit on units that leave a location next to the enemy (by retreat order
 * or by moving off): every enemy-held location next to it rolls one die, and
 * each roll of PURSUIT_HIT_ROLL or more costs the departing stack a step.
 */
export const PURSUIT_HIT_ROLL = 5;
/** Actions a day added to (or taken from) the computer's side, by difficulty. */
export const CPU_ACTION_BONUS = { easy: -1, normal: 0, hard: 1 } as const;


export const DATES = [
  '24 Feb', '25 Feb', '26 Feb', '27 Feb', '28 Feb', '1 Mar', '2 Mar',
  '3 Mar', '4 Mar', '5 Mar', '6 Mar', '7 Mar', '8 Mar', '9 Mar',
];

/** One line of what a weather type does: good for the side noted (or both), or a hindrance. */
export interface WeatherEffect {
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

export const WEATHER_INFO: Record<
  Weather,
  { label: string; short: string; actions: number; note: string; effects: WeatherEffect[] }
> = {
  clear: {
    label: 'Clear, frozen ground',
    short: 'Clear',
    actions: 4,
    note: 'All roads open. Russian air support (+1 column).',
    effects: [
      { text: 'Frozen ground: all roads at normal cost', tone: 'good' },
      { text: 'Russian air support: +1 column on Russian attacks', tone: 'neutral' },
      { text: `Russian air reconnaissance sees ${RU_AIR_RECON_RANGE} roads out`, tone: 'neutral' },
      { text: 'Air assaults possible', tone: 'neutral' },
    ],
  },
  overcast: {
    label: 'Overcast',
    short: 'Overcast',
    actions: 3,
    note: 'No air support.',
    effects: [
      { text: 'All roads at normal cost', tone: 'good' },
      { text: 'No Russian air support or air reconnaissance', tone: 'bad' },
      { text: 'Air assaults possible', tone: 'neutral' },
    ],
  },
  rain: {
    label: 'Rain / thaw',
    short: 'Rain',
    actions: 2,
    note: 'Minor roads closed to heavy units; roads cost +1.',
    effects: [
      { text: 'Roads and river crossings cost +1 MP', tone: 'bad' },
      { text: 'Minor roads closed to armour and mech', tone: 'bad' },
      { text: 'No air support, reconnaissance or air assaults', tone: 'bad' },
    ],
  },
  mud: {
    label: 'Mud (rasputitsa)',
    short: 'Mud',
    actions: 2,
    note: 'Heavy units on highways only; off-highway attacks −1 column.',
    effects: [
      { text: 'Armour and mech can move on highways only', tone: 'bad' },
      { text: 'Attacks not along a highway: −1 column', tone: 'bad' },
      { text: 'No air support, reconnaissance or air assaults', tone: 'bad' },
    ],
  },
};

/** Weather odds by period, as weights for [clear, overcast, rain, mud]. */
export function weatherWeights(day: number): [number, number, number, number] {
  if (day <= 5) return [3, 2, 1, 0];
  if (day <= 10) return [2, 2, 1, 1];
  return [1, 2, 2, 2];
}

export const HEAVY: UnitType[] = ['armour', 'mech'];

export const EDGE_COST = { highway: 1, road: 2, minor: 3, crossing: 3 } as const;

/** Combat results table: [attacker steps lost, defender steps lost, defender retreats]. */
export type CrtResult = [number, number, 0 | 1];

export const CRT_COLUMNS = ['1:3', '1:2', '1:1', '1.5:1', '2:1', '3:1', '4:1', '6:1'];
const COLUMN_THRESHOLDS = [0.5, 1, 1.5, 2, 3, 4, 6];

/** Defenders in cities ignore retreat results below these columns (3:1 and 4:1). */
export const CITY_HOLD_COLUMN = 5;
export const MAJOR_CITY_HOLD_COLUMN = 6;

export function oddsColumn(ratio: number): number {
  let col = 0;
  for (const t of COLUMN_THRESHOLDS) if (ratio >= t) col++;
  return col;
}

// Rows are columns; entries indexed by d6 roll 1..6.
export const CRT: CrtResult[][] = [
  /* 1:3   */ [[2, 0, 0], [2, 0, 0], [2, 0, 0], [1, 0, 0], [1, 0, 0], [1, 1, 0]],
  /* 1:2   */ [[2, 0, 0], [2, 0, 0], [1, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
  /* 1:1   */ [[2, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, 0], [0, 1, 0], [0, 1, 1]],
  /* 1.5:1 */ [[1, 0, 0], [1, 1, 0], [0, 1, 0], [1, 1, 1], [0, 1, 1], [0, 2, 1]],
  /* 2:1   */ [[1, 1, 0], [0, 1, 0], [1, 1, 1], [0, 1, 1], [0, 1, 1], [0, 2, 1]],
  /* 3:1   */ [[1, 1, 0], [0, 1, 1], [0, 1, 1], [1, 2, 1], [0, 2, 1], [0, 2, 1]],
  /* 4:1   */ [[0, 1, 1], [0, 1, 1], [1, 2, 1], [0, 2, 1], [0, 2, 1], [0, 3, 1]],
  /* 6:1   */ [[0, 1, 1], [0, 2, 1], [0, 2, 1], [0, 2, 1], [0, 3, 1], [0, 3, 1]],
];
