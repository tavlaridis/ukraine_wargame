import type { Side, UnitType } from '../../engine/types';
import { bmps, btrs } from './carriers';
import { lightInfantry, lineInfantry } from './infantry';
import { tanks } from './tank';
import type { BattleModel } from './types';

type Kind = Record<Side, BattleModel>;

/**
 * What stands on the battlefield for each kind of unit: one model per step, in this order.
 * Losses come off the end of the list, so the model that says what the unit is goes first.
 */
const FORMATION: Record<UnitType, Kind[]> = {
  armour: [tanks, tanks, bmps, tanks],
  mech: [bmps, lineInfantry, bmps, tanks],
  motor: [btrs, lineInfantry, btrs, lineInfantry],
  airborne: [lineInfantry, bmps, lineInfantry, lineInfantry],
  marines: [lineInfantry, btrs, lineInfantry, btrs],
  territorial: [lightInfantry],
  guard: [lineInfantry, btrs, lightInfantry, btrs],
};

/** The models for a unit with this many steps left, front of the formation first. */
export function modelsFor(type: UnitType, side: Side, steps: number): BattleModel[] {
  const formation = FORMATION[type];
  return Array.from({ length: steps }, (_, i) => formation[i % formation.length][side]);
}

export const allModels: readonly BattleModel[] = [tanks, bmps, btrs, lineInfantry, lightInfantry].flatMap((kind) => [kind.RU, kind.UA]);
