// Western support: how willing the West is to back Ukraine. It falls when
// Ukrainian cities fall and recovers while the line holds, and it decides how
// much aid arrives and how well equipped the reserve brigades are. So Ukraine
// cannot simply pack Kyiv and the ports and let the rest of the country go.
import { GRAPH } from './graph';
import { SUPPORT, WESTERN_AID_DAY } from './rules';
import type { GameState } from './types';

export type SupportLevel = 'strong' | 'steady' | 'wavering' | 'fading';

export const SUPPORT_LABEL: Record<SupportLevel, string> = {
  strong: 'Strong',
  steady: 'Steady',
  wavering: 'Wavering',
  fading: 'Fading',
};

/** What a location counts for in Western capitals: 0 for anything but a Ukrainian city outside the Donbas. */
export function supportWeight(node: string): number {
  const n = GRAPH.node(node);
  // The Donbas has been at war since 2014: the West expects losses there.
  if (n.owner !== 'UA' || !GRAPH.isCity(node) || GRAPH.has(node, 'donbas')) return 0;
  return GRAPH.has(node, 'major_city') ? SUPPORT.majorCity : SUPPORT.city;
}

/** Is Western support in play? Not in games saved before it existed. */
export const supportOn = (state: GameState): boolean => state.support !== undefined;

export function levelOf(support: number): SupportLevel {
  if (support >= SUPPORT.strongFrom) return 'strong';
  if (support >= SUPPORT.steadyFrom) return 'steady';
  return support >= SUPPORT.waveringFrom ? 'wavering' : 'fading';
}

/** The level now. Games without the rule play as they always did: brigades in full, no daily aid (see aidSteps). */
export const supportLevel = (state: GameState): SupportLevel => levelOf(state.support ?? SUPPORT.steadyFrom);

export const clampSupport = (n: number) => Math.max(0, Math.min(SUPPORT.max, n));

/** Support as it will stand at the next dawn if no more cities change hands today. */
export function supportTomorrow(state: GameState): number | undefined {
  if (state.support === undefined) return undefined;
  return clampSupport(state.support + duskGains(state).reduce((n, g) => n + g.by, 0));
}

/** What today has earned Ukraine so far, added to support at dusk. */
export function duskGains(state: GameState): { by: number; why: string }[] {
  const gains = [];
  if (!state.stats.supportCityLost) gains.push({ by: SUPPORT.quietDay, why: 'Ukraine holds its cities' });
  if (state.stats.ruUnitsLost > 0) gains.push({ by: SUPPORT.victoryDay, why: 'A Russian unit is destroyed' });
  return gains;
}

/** Actions a day Ukraine gains or loses with support as it stands. */
export const supportActions = (state: GameState): number => (supportOn(state) ? SUPPORT.actions[supportLevel(state)] : 0);

/** Is Ukraine short of ammunition, so that Russian attacks go in at better odds? */
export const ammunitionShort = (state: GameState): boolean =>
  supportOn(state) && state.day >= SUPPORT.shortageFirstDay && state.support! < SUPPORT.steadyFrom;

/** Steps given back to worn-down Ukrainian units each dawn. */
export function aidSteps(state: GameState): number {
  if (!supportOn(state) || state.day < SUPPORT.aidFirstDay) return 0;
  return SUPPORT.aid[supportLevel(state)];
}

/** Steps missing from a scheduled Ukrainian brigade when it arrives. */
export const brigadeShortfall = (support: number | undefined): number =>
  support !== undefined && support < SUPPORT.steadyFrom ? SUPPORT.brigadeShortfall : 0;

/** Does the daily Territorial Defence brigade still form? With support fading there are no weapons to hand out. */
export const territorialsForm = (support: number | undefined): boolean => support === undefined || levelOf(support) !== 'fading';

/** What support at this level means for Ukraine, one short line per effect, as things stand on `day`. */
export function supportEffects(level: SupportLevel, day: number): string[] {
  const from = (first: number) => (day < first ? ` from day ${first}` : '');
  const steps = SUPPORT.aid[level];
  const actions = SUPPORT.actions[level];
  const out: string[] = [];
  if (actions) out.push(`Ukraine ${actions > 0 ? '+' : '−'}${Math.abs(actions)} action a day`);
  if (steps) out.push(`Aid restores ${steps} steps each dawn${from(SUPPORT.aidFirstDay)}`);
  if (level === 'strong' || level === 'steady') return out;
  out.push(`Ammunition short: Russian attacks +${SUPPORT.shortageColumns} column${from(SUPPORT.shortageFirstDay)}`);
  out.push(`No aid; new brigades arrive ${SUPPORT.brigadeShortfall} step short`);
  if (level === 'fading') out.push('No new Territorial Defence, no anti-tank weapons');
  return out;
}

/** Do Western anti-tank weapons blunt Russian armour today? */
export const antiTankWeapons = (state: GameState): boolean => state.day >= WESTERN_AID_DAY && supportLevel(state) !== 'fading';
