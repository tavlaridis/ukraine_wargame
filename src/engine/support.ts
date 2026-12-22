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
  return state.stats.supportCityLost ? state.support : clampSupport(state.support + SUPPORT.quietDay);
}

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

/** What support at this level means for Ukraine, in a few words, as things stand on `day`. */
export function supportEffect(level: SupportLevel, day: number): string {
  if (level === 'fading') return 'No aid and no new Territorial Defence, brigades arrive short, no anti-tank edge';
  if (level === 'wavering') return `No aid; new brigades arrive ${SUPPORT.brigadeShortfall} step short`;
  const steps = SUPPORT.aid[level];
  return `Aid restores ${steps} step${steps > 1 ? 's' : ''} each dawn${day < SUPPORT.aidFirstDay - 1 ? ` from day ${SUPPORT.aidFirstDay}` : ''}; brigades arrive in full`;
}

/** Do Western anti-tank weapons blunt Russian armour today? */
export const antiTankWeapons = (state: GameState): boolean => state.day >= WESTERN_AID_DAY && supportLevel(state) !== 'fading';
