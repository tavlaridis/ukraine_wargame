import type { Side, Unit, UnitType } from '../engine/types';

// Starting order of battle for the milestone-1 test scenario. Formation names
// are historical; strengths are game values and still need a research and
// balance pass (milestone 2 and 5).

export interface UnitTemplate {
  name: string;
  short: string;
  type: UnitType;
  attack: number;
  defence: number;
  mp: number;
  steps: number;
}

const T = (
  name: string,
  short: string,
  type: UnitType,
  attack: number,
  defence: number,
  mp: number,
  steps: number,
): UnitTemplate => ({ name, short, type, attack, defence, mp, steps });

export interface Placement {
  side: Side;
  node: string;
  unit: UnitTemplate;
}

const RU = (node: string, unit: UnitTemplate): Placement => ({ side: 'RU', node, unit });
const UA = (node: string, unit: UnitTemplate): Placement => ({ side: 'UA', node, unit });

export const SETUP: Placement[] = [
  // Russia: Belarus group (Kyiv west)
  RU('mazyr', T('35th Combined Arms Army', '35 CAA', 'mech', 6, 5, 6, 4)),
  RU('mazyr', T('36th Combined Arms Army', '36 CAA', 'mech', 6, 5, 6, 4)),
  RU('mazyr', T('76th Guards Air Assault Division', '76 VDV', 'airborne', 5, 4, 4, 3)),
  RU('homel', T('41st Combined Arms Army', '41 CAA', 'mech', 6, 5, 6, 4)),
  RU('homel', T('29th Combined Arms Army', '29 CAA', 'motor', 5, 4, 6, 3)),
  RU('homel', T('98th Guards Airborne Division', '98 VDV', 'airborne', 5, 4, 4, 3)),
  // Russia: Sumy / Konotop axis (Kyiv east)
  RU('bryansk', T('4th Guards "Kantemirovskaya" Tank Division', '4 Gds TD', 'armour', 8, 5, 6, 4)),
  RU('bryansk', T('2nd Guards "Tamanskaya" Motor Rifle Division', '2 Gds MRD', 'mech', 6, 5, 6, 4)),
  // Russia: Kharkiv
  RU('belgorod', T('6th Combined Arms Army', '6 CAA', 'mech', 6, 5, 6, 4)),
  RU('belgorod', T('20th Combined Arms Army', '20 CAA', 'mech', 6, 5, 6, 4)),
  RU('valuyki', T('144th Guards Motor Rifle Division', '144 MRD', 'mech', 5, 5, 6, 3)),
  // Russia: Donbas
  RU('donetsk', T('8th Guards Combined Arms Army', '8 CAA', 'mech', 6, 5, 6, 4)),
  RU('donetsk', T('1st Army Corps (DPR)', '1 AC', 'motor', 4, 4, 4, 3)),
  RU('luhansk', T('2nd Army Corps (LPR)', '2 AC', 'motor', 4, 4, 4, 3)),
  RU('rostov', T('150th Motor Rifle Division', '150 MRD', 'mech', 6, 5, 6, 4)),
  // Russia: Crimea
  RU('dzhankoi', T('58th Combined Arms Army', '58 CAA', 'mech', 6, 5, 6, 4)),
  RU('dzhankoi', T('49th Combined Arms Army', '49 CAA', 'mech', 6, 5, 6, 4)),
  RU('dzhankoi', T('7th Guards Mountain Air Assault Division', '7 VDV', 'airborne', 5, 4, 4, 3)),

  // Ukraine: Kyiv
  UA('kyiv', T('72nd Mechanized Brigade "Black Zaporozhians"', '72 Mech', 'mech', 4, 5, 6, 3)),
  UA('kyiv', T('4th Rapid Reaction Brigade (National Guard)', '4 RRB', 'guard', 3, 4, 6, 3)),
  UA('zhytomyr', T('95th Air Assault Brigade', '95 AAB', 'airborne', 4, 4, 6, 3)),
  // Ukraine: north-east
  UA('chernihiv', T('1st Tank Brigade "Siverska"', '1 Tank', 'armour', 5, 5, 6, 3)),
  UA('konotop', T('58th Motorized Brigade', '58 Mot', 'motor', 3, 4, 6, 3)),
  UA('okhtyrka', T('93rd Mechanized Brigade "Kholodnyi Yar"', '93 Mech', 'mech', 4, 5, 6, 3)),
  UA('kharkiv', T('92nd Mechanized Brigade', '92 Mech', 'mech', 4, 5, 6, 3)),
  // Ukraine: Donbas
  UA('sievierodonetsk', T('57th Motorized Brigade', '57 Mot', 'motor', 3, 4, 6, 3)),
  UA('bakhmut', T('54th Mechanized Brigade', '54 Mech', 'mech', 4, 5, 6, 3)),
  UA('kramatorsk', T('24th Mechanized Brigade', '24 Mech', 'mech', 4, 5, 6, 3)),
  UA('volnovakha', T('53rd Mechanized Brigade', '53 Mech', 'mech', 4, 5, 6, 3)),
  UA('mariupol', T('36th Marine Brigade', '36 Mar', 'marines', 3, 5, 4, 3)),
  UA('mariupol', T('Azov Regiment (National Guard)', 'Azov', 'guard', 3, 5, 4, 2)),
  // Ukraine: south and reserves
  UA('kherson', T('59th Motorized Brigade', '59 Mot', 'motor', 3, 4, 6, 3)),
  UA('mykolaiv', T('79th Air Assault Brigade', '79 AAB', 'airborne', 4, 4, 6, 3)),
  UA('odesa', T('28th Mechanized Brigade', '28 Mech', 'mech', 4, 5, 6, 3)),
  UA('kryvyi_rih', T('17th Tank Brigade', '17 Tank', 'armour', 5, 5, 6, 3)),
  UA('dnipro', T('25th Airborne Brigade', '25 AB', 'airborne', 4, 4, 6, 3)),
];

/** Scheduled reinforcements, placed at dawn of the given day. */
export interface Reinforcement extends Placement {
  day: number;
}

export const REINFORCEMENTS: Reinforcement[] = [
  { day: 4, side: 'UA', node: 'khmelnytskyi', unit: T('4th Tank Brigade', '4 Tank', 'armour', 5, 5, 6, 3) },
  { day: 5, side: 'UA', node: 'rivne', unit: T('80th Air Assault Brigade', '80 AAB', 'airborne', 4, 4, 6, 3) },
  { day: 7, side: 'UA', node: 'rivne', unit: T('14th Mechanized Brigade', '14 Mech', 'mech', 4, 5, 6, 3) },
  { day: 9, side: 'UA', node: 'khmelnytskyi', unit: T('10th Mountain Assault Brigade', '10 MAB', 'motor', 3, 5, 5, 3) },
  { day: 6, side: 'RU', node: 'belgorod', unit: T('1st Guards Tank Army (reserve)', '1 GTA', 'armour', 8, 5, 6, 4) },
  { day: 8, side: 'RU', node: 'valuyki', unit: T('3rd Motor Rifle Division', '3 MRD', 'mech', 5, 5, 6, 3) },
  { day: 10, side: 'RU', node: 'rostov', unit: T('Rosgvardia / Kadyrovite group', 'Rosgv', 'motor', 4, 3, 5, 2) },
];

/** Territorial Defence brigades: one appears each dawn from day 2 in a held city. */
export const TERRITORIAL_DEFENCE: { node: string; name: string; short: string }[] = [
  { node: 'kyiv', name: '112th Territorial Defence Brigade', short: '112 TD' },
  { node: 'kharkiv', name: '113th Territorial Defence Brigade', short: '113 TD' },
  { node: 'chernihiv', name: '119th Territorial Defence Brigade', short: '119 TD' },
  { node: 'mykolaiv', name: '123rd Territorial Defence Brigade', short: '123 TD' },
  { node: 'odesa', name: '122nd Territorial Defence Brigade', short: '122 TD' },
  { node: 'kyiv', name: '241st Territorial Defence Brigade', short: '241 TD' },
  { node: 'dnipro', name: '108th Territorial Defence Brigade', short: '108 TD' },
  { node: 'zaporizhzhia', name: '110th Territorial Defence Brigade', short: '110 TD' },
  { node: 'sumy', name: '117th Territorial Defence Brigade', short: '117 TD' },
  { node: 'poltava', name: '116th Territorial Defence Brigade', short: '116 TD' },
  { node: 'zhytomyr', name: '114th Territorial Defence Brigade', short: '114 TD' },
  { node: 'kramatorsk', name: '109th Territorial Defence Brigade', short: '109 TD' },
  { node: 'kyiv', name: '130th Territorial Defence Battalion', short: '130 TD' },
];

export const TD_STATS = { type: 'territorial' as UnitType, attack: 1, defence: 3, mp: 3, steps: 2 };

export function makeUnit(id: string, p: Placement): Unit {
  return {
    id,
    name: p.unit.name,
    short: p.unit.short,
    side: p.side,
    type: p.unit.type,
    attack: p.unit.attack,
    defence: p.unit.defence,
    mp: p.unit.mp,
    steps: p.unit.steps,
    maxSteps: p.unit.steps,
    node: p.node,
    acted: false,
    tired: false,
    dugIn: false,
    movedToday: false,
    airdropUsed: false,
  };
}
