import type { Badge, BadgeShape, Side, Unit, UnitType } from '../engine/types';

// Order of battle for 24 February 2022 and the reinforcement schedule.
//
// Formation names are historical. Russian units are armies, corps and
// divisions; Ukrainian units are brigades, so the counter counts roughly
// balance. Strengths are game values, not head counts, and are tuned in the
// balance milestone. Insignia are our own designs (shape, colours and a short
// mark), not official emblems.

export interface UnitTemplate {
  name: string;
  short: string;
  type: UnitType;
  attack: number;
  defence: number;
  mp: number;
  steps: number;
  badge: Badge;
}

export interface Placement {
  side: Side;
  node: string;
  unit: UnitTemplate;
  /** Where the formation fought, for the order-of-battle page. */
  axis: string;
}

const B = (shape: BadgeShape, bg: string, fg: string, mark?: string): Badge => ({ shape, bg, fg, mark });

// Standard profiles: [type, attack, defence, mp, steps].
type Profile = [UnitType, number, number, number, number];
const P = {
  ruTankDiv: ['armour', 9, 5, 8, 4],
  ruArmy: ['mech', 7, 5, 8, 4],
  ruMotorArmy: ['motor', 6, 4, 8, 3],
  ruDiv: ['mech', 6, 5, 8, 3],
  ruVdv: ['airborne', 5, 4, 5, 3],
  ruCorps: ['mech', 6, 5, 8, 3],
  ruProxy: ['motor', 4, 4, 5, 3],
  ruProxyBde: ['motor', 3, 3, 5, 2],
  ruMotorBde: ['motor', 4, 4, 6, 3],
  ruNaval: ['marines', 4, 5, 5, 3],
  ruRosgv: ['guard', 4, 3, 6, 2],
  uaTank: ['armour', 5, 5, 8, 3],
  uaMech: ['mech', 4, 5, 8, 3],
  uaMotor: ['motor', 3, 4, 8, 3],
  uaAir: ['airborne', 4, 4, 8, 3],
  uaMarine: ['marines', 3, 5, 5, 3],
  uaGuard: ['guard', 3, 4, 8, 3],
  uaMountain: ['motor', 3, 5, 6, 3],
} satisfies Record<string, Profile>;

const T = (name: string, short: string, profile: Profile, badge: Badge): UnitTemplate => {
  const [type, attack, defence, mp, steps] = profile;
  return { name, short, type, attack, defence, mp, steps, badge };
};

const RU = (node: string, axis: string, unit: UnitTemplate): Placement => ({ side: 'RU', node, axis, unit });
const UA = (node: string, axis: string, unit: UnitTemplate): Placement => ({ side: 'UA', node, axis, unit });

// Palettes
const R = { red: '#b71c1c', black: '#1b1b1b', white: '#f5f5f5', gold: '#d4a017', blue: '#1e5aa8', green: '#2e6b30', orange: '#e0761b' };
const U = { blue: '#0057b7', yellow: '#ffd700', black: '#1b1b1b', white: '#f5f5f5', green: '#3b6b2c', red: '#a31f1f', crimson: '#7d1028' };

const KYIV_W = 'Belarus → Kyiv west bank';
const KYIV_E = 'Chernihiv / Sumy → Kyiv east bank';
const KHARKIV = 'Belgorod → Kharkiv / Izium';
const DONBAS = 'Donbas';
const SOUTH = 'Crimea → Kherson / Melitopol';

export const SETUP: Placement[] = [
  // ---- Russia: Belarus group, aimed at Kyiv's west bank
  RU('mazyr', KYIV_W, T('5th Combined Arms Army', '5 CAA', P.ruMotorArmy, B('star', R.red, R.white, '5'))),
  RU('mazyr', KYIV_W, T('36th Combined Arms Army', '36 CAA', P.ruMotorArmy, B('star', R.black, R.gold, '36'))),
  RU('mazyr', KYIV_W, T('106th Guards Airborne Division', '106 VDV', P.ruVdv, B('wing', R.blue, R.white, '106'))),
  RU('khoiniki', KYIV_W, T('35th Combined Arms Army', '35 CAA', P.ruArmy, B('star', R.gold, R.black, '35'))),
  RU('khoiniki', KYIV_W, T('76th Guards Air Assault Division', '76 VDV', P.ruVdv, B('wing', R.blue, R.gold, '76'))),
  RU('khoiniki', KYIV_W, T('98th Guards Airborne Division', '98 VDV', P.ruVdv, B('wing', R.blue, R.orange, '98'))),
  RU('homel', KYIV_E, T('41st Combined Arms Army', '41 CAA', P.ruArmy, B('shield', R.red, R.gold, '41'))),
  RU('homel', KYIV_W, T('29th Combined Arms Army', '29 CAA', P.ruMotorArmy, B('star', R.green, R.white, '29'))),
  RU('bryansk', KYIV_E, T('90th Guards Tank Division', '90 Gds TD', P.ruTankDiv, B('diamond', R.black, R.red, '90'))),
  // ---- Russia: 1st Guards Tank Army out of Kursk and Belgorod
  RU('kursk', KYIV_E, T('4th Guards "Kantemirovskaya" Tank Division', '4 Gds TD', P.ruTankDiv, B('diamond', R.red, R.gold, 'K'))),
  RU('kursk', KYIV_E, T('2nd Guards "Tamanskaya" Motor Rifle Division', '2 Gds MRD', P.ruDiv, B('shield', R.blue, R.gold, 'T'))),
  RU('belgorod', KHARKIV, T('47th Guards Tank Division', '47 Gds TD', P.ruTankDiv, B('diamond', R.gold, R.red, '47'))),
  RU('belgorod', KHARKIV, T('6th Combined Arms Army', '6 CAA', P.ruMotorArmy, B('star', R.blue, R.white, '6'))),
  RU('belgorod', KHARKIV, T('11th Army Corps', '11 AC', P.ruCorps, B('square', R.black, R.white, '11'))),
  // ---- Russia: 20th Combined Arms Army towards Izium
  RU('valuyki', KHARKIV, T('3rd Motor Rifle Division', '3 MRD', P.ruDiv, B('triangle', R.red, R.white, '3'))),
  RU('valuyki', KHARKIV, T('144th Guards Motor Rifle Division', '144 MRD', P.ruDiv, B('triangle', R.black, R.gold, '144'))),
  // ---- Russia: Donbas
  RU('luhansk', DONBAS, T('2nd Army Corps (LPR)', '2 AC LPR', P.ruProxy, B('hex', R.blue, R.white, 'L'))),
  RU('horlivka', DONBAS, T('1st Army Corps (DPR)', '1 AC DPR', P.ruProxy, B('hex', R.black, R.white, 'D'))),
  RU('donetsk', DONBAS, T('8th Guards Combined Arms Army', '8 CAA', P.ruArmy, B('star', R.black, R.red, '8'))),
  RU('donetsk', DONBAS, T('20th Guards Motor Rifle Division', '20 MRD', P.ruDiv, B('triangle', R.gold, R.black, '20'))),
  RU('novoazovsk', DONBAS, T('150th Motor Rifle Division', '150 MRD', P.ruDiv, B('triangle', R.blue, R.white, '150'))),
  // ---- Russia: Crimea
  RU('dzhankoi', SOUTH, T('58th Combined Arms Army', '58 CAA', P.ruArmy, B('star', R.red, R.gold, '58'))),
  RU('dzhankoi', SOUTH, T('22nd Army Corps', '22 AC', P.ruCorps, B('square', R.blue, R.white, '22'))),
  RU('armiansk', SOUTH, T('49th Combined Arms Army', '49 CAA', P.ruMotorArmy, B('star', R.white, R.red, '49'))),
  RU('armiansk', SOUTH, T('7th Guards Mountain Air Assault Division', '7 VDV', P.ruVdv, B('wing', R.blue, R.red, '7'))),
  RU('armiansk', SOUTH, T('810th Guards Naval Infantry Brigade', '810 NIB', P.ruNaval, B('circle', R.black, R.white, '810'))),

  // ---- Russia: second-line infantry, proxies and security troops, all committed from day 1
  RU('dzhankoi', SOUTH, T('42nd Guards Motor Rifle Division', '42 MRD', P.ruDiv, B('triangle', R.red, R.gold, '42'))),
  RU('valuyki', KHARKIV, T('2nd Guards Combined Arms Army', '2 CAA', P.ruArmy, B('star', R.blue, R.gold, '2'))),
  RU('rostov', DONBAS, T('Kadyrovite battalions', 'Kadyr', P.ruRosgv, B('hex', R.green, R.white, 'K'))),
  RU('homel', KYIV_E, T('55th Mountain Motor Rifle Brigade', '55 MRB', P.ruMotorBde, B('triangle', R.green, R.gold, '55'))),
  RU('bryansk', KYIV_E, T('27th Guards Motor Rifle Brigade', '27 MRB', P.ruMotorBde, B('triangle', R.black, R.white, '27'))),
  RU('bryansk', KYIV_E, T('11th Guards Air Assault Brigade', '11 AAB', P.ruVdv, B('wing', R.blue, R.white, '11'))),
  RU('kursk', KYIV_E, T('Rosgvardia Central District battalions', 'Rosgv C', P.ruRosgv, B('hex', R.green, R.gold, 'RC'))),
  RU('millerovo', DONBAS, T('Rosgvardia Southern District battalions', 'Rosgv S', P.ruRosgv, B('hex', R.red, R.white, 'RS'))),
  RU('luhansk', DONBAS, T('4th Motor Rifle Brigade (LPR)', '4 Bde LPR', P.ruProxyBde, B('hex', R.blue, R.gold, 'L4'))),
  RU('luhansk', DONBAS, T('7th Motor Rifle Brigade (LPR)', '7 Bde LPR', P.ruProxyBde, B('hex', R.white, R.blue, 'L7'))),
  RU('horlivka', DONBAS, T('3rd "Berkut" Motor Rifle Brigade (DPR)', '3 Bde DPR', P.ruProxyBde, B('hex', R.black, R.gold, 'D3'))),
  RU('donetsk', DONBAS, T('5th "Oplot" Motor Rifle Brigade (DPR)', '5 Bde DPR', P.ruProxyBde, B('hex', R.white, R.black, 'D5'))),
  RU('novoazovsk', DONBAS, T('9th Marine Assault Regiment (DPR)', '9 Rgt DPR', P.ruProxyBde, B('circle', R.blue, R.gold, 'D9'))),
  // Extra Donbas formations for the eight-objective Donbas (balance: Russia needs strength there too).
  RU('millerovo', DONBAS, T('Wagner Group assault detachments', 'Wagner', P.ruDiv, B('hex', R.black, R.red, 'W'))),
  RU('novoazovsk', DONBAS, T('"Sparta" Battalion (DPR)', 'Sparta', P.ruProxyBde, B('hex', R.gold, R.black, 'Sp'))),
  RU('rostov', DONBAS, T('"Somalia" Battalion (DPR)', 'Somalia', P.ruProxyBde, B('hex', R.green, R.gold, 'So'))),

  // ---- Ukraine: thin peacetime garrisons, caught by surprise. Kyiv
  UA('kyiv', 'Kyiv', T('4th Rapid Reaction Brigade (National Guard)', '4 RRB', P.uaGuard, B('circle', U.green, U.yellow, '4'))),
  // ---- Ukraine: north-east
  UA('chernihiv', 'Chernihiv', T('1st Tank Brigade "Siverska"', '1 Tank', P.uaTank, B('shield', U.blue, U.yellow, '1'))),
  UA('okhtyrka', 'Sumy', T('93rd Mechanized Brigade "Kholodnyi Yar"', '93 Mech', P.uaMech, B('shield', U.black, U.red, '93'))),
  // ---- Ukraine: Kharkiv
  UA('kharkiv', 'Kharkiv', T('92nd Mechanized Brigade', '92 Mech', P.uaMech, B('shield', U.yellow, U.blue, '92'))),
  // ---- Ukraine: Donbas line
  UA('sievierodonetsk', DONBAS, T('57th Motorized Brigade', '57 Mot', P.uaMotor, B('circle', U.yellow, U.black, '57'))),
  UA('popasna', DONBAS, T('24th Mechanized Brigade', '24 Mech', P.uaMech, B('shield', U.green, U.yellow, '24'))),
  UA('bakhmut', DONBAS, T('54th Mechanized Brigade', '54 Mech', P.uaMech, B('shield', U.blue, U.white, '54'))),
  UA('volnovakha', DONBAS, T('53rd Mechanized Brigade', '53 Mech', P.uaMech, B('shield', U.white, U.blue, '53'))),
  UA('mariupol', 'Mariupol', T('36th Marine Brigade', '36 Mar', P.uaMarine, B('cross', U.blue, U.white, '36'))),
  UA('mariupol', 'Mariupol', T('Azov Regiment (National Guard)', 'Azov', ['guard', 3, 5, 5, 2], B('circle', U.yellow, U.blue, 'A'))),
  // ---- Ukraine: south
  UA('kherson', 'Kherson', T('59th Motorized Brigade', '59 Mot', P.uaMotor, B('circle', U.blue, U.yellow, '59'))),
  UA('odesa', 'Odesa', T('28th Mechanized Brigade', '28 Mech', P.uaMech, B('shield', U.blue, U.white, '28'))),
];

/** Scheduled reinforcements, placed at dawn of the given day if the location is still held. */
export interface Reinforcement extends Placement {
  day: number;
}

const RF = (day: number, p: Placement): Reinforcement => ({ day, ...p });

export const REINFORCEMENTS: Reinforcement[] = [
  // Russia: second echelons. Few and late: Russia peaks on day 1.
  RF(6, RU('belgorod', KHARKIV, T('1st Guards Tank Army (second echelon)', '1 GTA', P.ruTankDiv, B('diamond', R.black, R.gold, '1')))),
  RF(10, RU('rostov', DONBAS, T('BARS volunteer detachments', 'BARS', ['motor', 3, 3, 6, 2], B('hex', R.black, R.gold, 'B')))),

  // Ukraine: mobilised brigades and reserves arrive every day. Ukraine survives by
  // feeding them into the line faster than Russia can break it.
  RF(2, UA('kyiv', 'Kyiv', T('72nd Mechanized Brigade "Black Zaporozhians"', '72 Mech', P.uaMech, B('shield', U.black, U.yellow, '72')))),
  RF(2, UA('kharkiv', 'Kharkiv', T('3rd Operational Brigade (National Guard)', '3 NG', P.uaGuard, B('circle', U.green, U.white, '3')))),
  RF(2, UA('konotop', 'Sumy', T('58th Motorized Brigade', '58 Mot', P.uaMotor, B('circle', U.blue, U.white, '58')))),
  RF(3, UA('zhytomyr', 'Kyiv west', T('95th Air Assault Brigade', '95 AAB', P.uaAir, B('wing', U.crimson, U.white, '95')))),
  RF(3, UA('sloviansk', 'Kharkiv', T('81st Airmobile Brigade', '81 AMB', P.uaAir, B('wing', U.blue, U.white, '81')))),
  RF(3, UA('mykolaiv', 'Mykolaiv', T('79th Air Assault Brigade', '79 AAB', P.uaAir, B('wing', U.crimson, U.white, '79')))),
  RF(3, UA('kyiv', 'Kyiv south', T('3rd Special Purpose Regiment', '3 SPR', P.uaGuard, B('diamond', U.black, U.white, '3')))),
  RF(4, UA('kramatorsk', DONBAS, T('30th Mechanized Brigade', '30 Mech', P.uaMech, B('shield', U.red, U.white, '30')))),
  RF(4, UA('dnipro', 'Reserve', T('25th Airborne Brigade', '25 AB', P.uaAir, B('wing', U.blue, U.yellow, '25')))),
  RF(5, UA('rivne', 'Reserve', T('80th Air Assault Brigade', '80 AAB', P.uaAir, B('wing', U.crimson, U.yellow, '80')))),
  RF(5, UA('kryvyi_rih', 'Kryvyi Rih', T('17th Tank Brigade', '17 Tank', P.uaTank, B('shield', U.black, U.yellow, '17')))),
  RF(5, UA('zaporizhzhia', 'Reserve', T('56th Motorized Brigade', '56 Mot', P.uaMotor, B('circle', U.black, U.white, '56')))),
  RF(2, UA('kyiv', 'Kyiv', T('1st Operational Brigade (National Guard)', '1 NG', P.uaGuard, B('circle', U.blue, U.white, '1')))),
  RF(4, UA('khmelnytskyi', 'Reserve', T('4th Tank Brigade', '4 Tank', P.uaTank, B('shield', U.yellow, U.black, '4')))),
  RF(4, UA('odesa', 'Reserve', T('35th Marine Brigade', '35 Mar', P.uaMarine, B('cross', U.yellow, U.blue, '35')))),
  RF(5, UA('rivne', 'Reserve', T('14th Mechanized Brigade', '14 Mech', P.uaMech, B('shield', U.red, U.yellow, '14')))),
  RF(6, UA('khmelnytskyi', 'Reserve', T('128th Mountain Assault Brigade', '128 MAB', P.uaMountain, B('triangle', U.green, U.white, '128')))),
  RF(7, UA('ternopil', 'Reserve', T('10th Mountain Assault Brigade', '10 MAB', P.uaMountain, B('triangle', U.blue, U.white, '10')))),
  RF(8, UA('lviv', 'Reserve', T('International Legion', 'Int Leg', ['guard', 3, 4, 6, 2], B('circle', U.black, U.yellow, 'IL')))),
];

/** Territorial Defence brigades: one forms each dawn from day 2 in the first listed city that Ukraine still holds. */
export const TERRITORIAL_DEFENCE: { node: string; name: string; short: string }[] = [
  { node: 'kyiv', name: '112th Territorial Defence Brigade', short: '112 TD' },
  { node: 'kharkiv', name: '113th Territorial Defence Brigade', short: '113 TD' },
  { node: 'chernihiv', name: '119th Territorial Defence Brigade', short: '119 TD' },
  { node: 'mykolaiv', name: '123rd Territorial Defence Brigade', short: '123 TD' },
  { node: 'odesa', name: '122nd Territorial Defence Brigade', short: '122 TD' },
  { node: 'kyiv', name: '241st Territorial Defence Brigade', short: '241 TD' },
  { node: 'kherson', name: '124th Territorial Defence Brigade', short: '124 TD' },
  { node: 'dnipro', name: '108th Territorial Defence Brigade', short: '108 TD' },
  { node: 'zaporizhzhia', name: '110th Territorial Defence Brigade', short: '110 TD' },
  { node: 'sumy', name: '117th Territorial Defence Brigade', short: '117 TD' },
  { node: 'poltava', name: '116th Territorial Defence Brigade', short: '116 TD' },
  { node: 'zhytomyr', name: '114th Territorial Defence Brigade', short: '114 TD' },
  { node: 'cherkasy', name: '118th Territorial Defence Brigade', short: '118 TD' },
  { node: 'kramatorsk', name: '109th Territorial Defence Brigade', short: '109 TD' },
  { node: 'vinnytsia', name: '120th Territorial Defence Brigade', short: '120 TD' },
  { node: 'kyiv', name: '130th Territorial Defence Battalion', short: '130 TD' },
];

export const TD_STATS = { type: 'territorial' as UnitType, attack: 1, defence: 3, mp: 4, steps: 2 };
export const TD_BADGE: Badge = B('square', U.green, U.yellow, 'TD');

export function makeUnit(id: string, p: Pick<Placement, 'side' | 'node' | 'unit'>): Unit {
  return {
    id,
    name: p.unit.name,
    short: p.unit.short,
    side: p.side,
    type: p.unit.type,
    badge: p.unit.badge,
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
