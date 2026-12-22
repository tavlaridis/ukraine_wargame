// Events: historical moments and the fortunes of war, drawn at dawn. Each one
// shows as a popup and nudges the battle: actions, Logistics, losses, units,
// or a lasting combat modifier. Some put a decision to one side.
//
// Events use their own random stream (state.eventRng), so turning them on or
// off never changes the dice of a battle that would happen anyway.
import { makeUnit, type UnitTemplate } from '../data/units';
import { GRAPH } from './graph';
import { nextRandom } from './rng';
import { DATES, LOGISTICS_MAX } from './rules';
import { supportLevel } from './support';
import { arrivalNode, inflictLosses, mostWorn, other, sideName, spawnTerritorial, visibleNodes } from './game';
import type { EventModifier, FiredEvent, GameState, Side, Unit } from './types';

/** Random events: the chance at each dawn (day 2 on) that one is drawn. */
export const RANDOM_EVENT_CHANCE = 0.5;

export type EventEffect =
  /** Actions today for a side (never below 1). */
  | { kind: 'actions'; side: Side; n: number }
  /** The Russian Logistics pool (0 to its maximum). */
  | { kind: 'logistics'; n: number }
  /** Initiative, positive toward Russia. */
  | { kind: 'initiative'; n: number }
  /** A unit of `side` loses a step. `at` limits it to units at these locations. */
  | { kind: 'strike'; side: Side; prefer?: Unit['type'][]; at?: string[]; inUkraine?: boolean }
  /** The most worn-down unit of `side` gets a step back. */
  | { kind: 'restore'; side: Side; units: number }
  /** A new unit for `side` at the first of `at` with room (or the nearest depot). */
  | { kind: 'spawn'; side: Side; at: string[]; unit: UnitTemplate }
  /** One more Territorial Defence brigade forms. */
  | { kind: 'territorial' }
  /** A lasting effect, for `days` days counting today. */
  | { kind: 'modifier'; days: number; modifier: DistributiveOmit<EventModifier, 'untilDay'> }
  /** Words only: a rule that already exists, announced. */
  | { kind: 'note'; text: string };

type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;

export interface EventOption {
  label: string;
  /** What it does, in a few words, for the button. */
  summary: string;
  effects: EventEffect[];
  /** How much the computer likes this option (higher is better). */
  botScore: number;
}

export interface GameEventDef {
  id: string;
  title: string;
  /** Historical events happen on their day (if `when` allows); random ones are drawn. */
  kind: 'historical' | 'random';
  day?: number;
  /** The side the event helps, for colouring the popup. */
  favours: Side | null;
  /** What happened, a sentence or two. */
  text: string;
  /** For historical events: the real date. */
  date?: string;
  when?: (state: GameState) => boolean;
  effects?: EventEffect[];
  decision?: { side: Side; prompt: string; options: EventOption[] };
}

const T = (name: string, short: string, type: Unit['type'], attack: number, defence: number, mp: number, steps: number, badge: UnitTemplate['badge']): UnitTemplate => ({
  name,
  short,
  type,
  attack,
  defence,
  mp,
  steps,
  badge,
});

export const EVENTS: GameEventDef[] = [
  // ---------------------------------------------------------------- Historical
  {
    id: 'snake_island',
    kind: 'historical',
    day: 2,
    date: '24 February',
    title: 'Snake Island: “Russian warship, go…”',
    favours: 'UA',
    text: 'The border guards on Snake Island answer the cruiser Moskva with two famous words. The recording spreads across the country overnight.',
    effects: [{ kind: 'actions', side: 'UA', n: 1 }],
  },
  {
    id: 'antonov_airbridge',
    kind: 'historical',
    day: 2,
    date: '25 February',
    title: 'Air bridge at Antonov Airport',
    favours: 'RU',
    text: 'Paratroopers hold the runway at Hostomel. Transport aircraft can fly in fuel and ammunition for the Kyiv group.',
    when: (s) => s.control.hostomel === 'RU',
    effects: [{ kind: 'logistics', n: 3 }],
  },
  {
    id: 'runway_cratered',
    kind: 'historical',
    day: 2,
    date: '24 February',
    title: 'Antonov Airport runway cratered',
    favours: 'UA',
    text: 'Ukrainian artillery shells the runway at Hostomel. The planned air bridge to Kyiv never lands.',
    when: (s) => s.control.hostomel !== 'RU',
    effects: [{ kind: 'logistics', n: -2 }],
  },
  {
    id: 'irpin_dam',
    kind: 'historical',
    day: 3,
    date: '26 February',
    title: 'Flood the Irpin valley?',
    favours: null,
    text: 'Russian columns gather west of the Irpin river. Engineers could open the Kozarovychi dam and turn the floodplain in front of Kyiv into a marsh.',
    decision: {
      side: 'UA',
      prompt: 'Open the dam?',
      options: [
        {
          label: 'Open the dam',
          summary: 'Russian attacks on Kyiv from Hostomel or Makariv: −1 column for the rest of the war. Ukraine loses 1 action today.',
          effects: [
            { kind: 'actions', side: 'UA', n: -1 },
            {
              kind: 'modifier',
              days: 99,
              modifier: { kind: 'column', side: 'RU', columns: -1, label: 'Flooded Irpin: −1 column', from: ['hostomel', 'makariv', 'irpin'], into: ['kyiv', 'irpin'] },
            },
          ],
          botScore: 2,
        },
        {
          label: 'Keep the valley dry',
          summary: 'The engineers help elsewhere: Ukraine +1 action today.',
          effects: [{ kind: 'actions', side: 'UA', n: 1 }],
          botScore: 1,
        },
      ],
    },
  },
  {
    id: 'kadyrovtsy',
    kind: 'historical',
    day: 3,
    date: '26 February',
    title: 'Kadyrov’s men arrive',
    favours: 'RU',
    text: 'A column of Chechen Rosgvardia troops crosses from Belarus to reinforce the drive on Kyiv.',
    effects: [
      {
        kind: 'spawn',
        side: 'RU',
        at: ['khoiniki', 'mazyr', 'homel'],
        unit: T('141st Motorised Regiment (Rosgvardia)', '141 Kadyr', 'guard', 4, 3, 6, 2, { shape: 'hex', bg: '#2e6b30', fg: '#d4a017', mark: '141' }),
      },
    ],
  },
  {
    id: 'convoy',
    kind: 'historical',
    day: 4,
    date: '28 February',
    title: 'The 64 km convoy',
    favours: null,
    text: 'Satellite photos show a Russian column stretching 64 km north of Kyiv, jammed on the roads, short of fuel and stuck in the mud.',
    decision: {
      side: 'RU',
      prompt: 'What should the convoy do?',
      options: [
        {
          label: 'Push it through',
          summary: 'Tempo first: Russia +1 action today, but Logistics −3 as fuel runs out.',
          effects: [
            { kind: 'actions', side: 'RU', n: 1 },
            { kind: 'logistics', n: -3 },
          ],
          botScore: 1,
        },
        {
          label: 'Halt and refuel',
          summary: 'Supply first: Logistics +4, but Russia −1 action today.',
          effects: [
            { kind: 'logistics', n: 4 },
            { kind: 'actions', side: 'RU', n: -1 },
          ],
          botScore: 2,
        },
      ],
    },
  },
  {
    id: 'swift',
    kind: 'historical',
    day: 5,
    date: '26–28 February',
    title: 'Sanctions: banks cut from SWIFT',
    favours: 'UA',
    text: 'The West cuts major Russian banks from SWIFT and freezes the central bank’s reserves. Spare parts and payments to suppliers dry up.',
    effects: [{ kind: 'logistics', n: -2 }],
  },
  {
    id: 'kharkiv_strike',
    kind: 'historical',
    day: 6,
    date: '1 March',
    title: 'Missiles hit Freedom Square',
    favours: 'RU',
    text: 'A cruise missile strikes the regional administration in central Kharkiv.',
    // Fires whenever Ukraine holds the city, so the popup itself never gives away whether troops are there.
    when: (s) => s.control.kharkiv === 'UA',
    effects: [{ kind: 'strike', side: 'UA', at: ['kharkiv'] }],
  },
  {
    id: 'javelins',
    kind: 'historical',
    day: 6,
    date: 'early March',
    title: 'Javelins and NLAWs reach the front',
    favours: 'UA',
    text: 'Western anti-tank missiles, flown in since January, are now in the hands of front-line infantry.',
    effects: [{ kind: 'note', text: 'Russian attacks that include armour: −1 column, unless Western support is fading.' }],
  },
  {
    id: 'kherson_falls',
    kind: 'historical',
    day: 7,
    date: '2 March',
    title: 'Kherson falls',
    favours: 'RU',
    text: 'Kherson is the first regional capital to fall. Russian commanders are emboldened.',
    when: (s) => s.control.kherson === 'RU',
    effects: [{ kind: 'initiative', n: 1 }],
  },
  {
    id: 'zaporizhzhia_npp',
    kind: 'historical',
    day: 8,
    date: '4 March',
    title: 'Shelling at the nuclear plant',
    favours: 'UA',
    text: 'Russian troops fire on Europe’s largest nuclear power plant at Enerhodar. The world watches a fire burn next to the reactors.',
    when: (s) => s.control.enerhodar === 'RU',
    effects: [{ kind: 'actions', side: 'UA', n: 1 }],
  },
  {
    id: 'aid_package',
    kind: 'historical',
    day: 9,
    date: 'early March',
    title: 'European weapons arrive',
    favours: 'UA',
    text: 'The EU pays for lethal aid for the first time. Ammunition and spare parts reach depleted brigades.',
    // The West only pays when it still believes in Ukraine.
    when: (s) => worn(s, 'UA') && ['strong', 'steady'].includes(supportLevel(s)),
    effects: [{ kind: 'restore', side: 'UA', units: 2 }],
  },

  // ---------------------------------------------------------------- Random: Ukraine
  {
    id: 'bayraktar',
    kind: 'random',
    title: 'Bayraktar strike',
    favours: 'UA',
    text: 'A Turkish-built TB2 drone catches a Russian column on the road.',
    effects: [{ kind: 'strike', side: 'RU', prefer: ['armour', 'mech'], inUkraine: true }],
  },
  {
    id: 'partisans',
    kind: 'random',
    title: 'Partisans hit the supply lines',
    favours: 'UA',
    text: 'Fuel trucks burn behind the front, and Belarusian railway workers sabotage the lines feeding the invasion.',
    effects: [{ kind: 'logistics', n: -3 }],
  },
  {
    id: 'civilians',
    kind: 'random',
    title: 'Civilians block the road',
    favours: 'UA',
    text: 'Unarmed townspeople stand in front of a Russian column and refuse to move.',
    effects: [{ kind: 'actions', side: 'RU', n: -1 }],
  },
  {
    id: 'volunteers',
    kind: 'random',
    title: 'Queues at the recruiting stations',
    favours: 'UA',
    text: 'Volunteers queue around the block. Another Territorial Defence brigade forms.',
    effects: [{ kind: 'territorial' }],
  },
  {
    id: 'captured_tanks',
    kind: 'random',
    title: 'Abandoned Russian tanks',
    favours: 'UA',
    text: 'Farmers tow away tanks left without fuel. Ukrainian crews put them back into service.',
    when: (s) => worn(s, 'UA'),
    effects: [{ kind: 'restore', side: 'UA', units: 1 }],
  },
  {
    id: 'air_defence',
    kind: 'random',
    title: 'Air defence ambush',
    favours: 'UA',
    text: 'Ukrainian air defence, dispersed before the war, shoots down several attack aircraft. Russian pilots stay away today.',
    effects: [{ kind: 'modifier', days: 1, modifier: { kind: 'noAirSupport', label: 'Air defence ambush: no Russian air support' } }],
  },
  {
    id: 'fuel_shortage',
    kind: 'random',
    title: 'Fuel shortage',
    favours: 'UA',
    text: 'Tanks stall with empty tanks. Russian units wait for fuel trucks that do not come.',
    effects: [
      { kind: 'actions', side: 'RU', n: -1 },
      { kind: 'logistics', n: -1 },
    ],
  },

  // ---------------------------------------------------------------- Random: Russia
  {
    id: 'iskander',
    kind: 'random',
    title: 'Missile strike',
    favours: 'RU',
    text: 'Iskander and Kalibr missiles hit a Ukrainian base far behind the front.',
    effects: [{ kind: 'strike', side: 'UA' }],
  },
  {
    id: 'rail_resupply',
    kind: 'random',
    title: 'Trains get through',
    favours: 'RU',
    text: 'Railway troops reopen a line from the border. Fuel and shells reach the front.',
    effects: [{ kind: 'logistics', n: 4 }],
  },
  {
    id: 'saboteurs',
    kind: 'random',
    title: 'Saboteurs in the rear',
    favours: 'RU',
    text: 'Russian sabotage groups in Ukrainian uniforms spread confusion. Checkpoints go up and units move slowly.',
    effects: [{ kind: 'actions', side: 'UA', n: -1 }],
  },
  {
    id: 'jamming',
    kind: 'random',
    title: 'Electronic warfare',
    favours: 'RU',
    text: 'Russian jammers blind Ukrainian radios and drones along the front.',
    effects: [{ kind: 'modifier', days: 1, modifier: { kind: 'column', side: 'UA', columns: -1, label: 'Radios jammed: −1 column' } }],
  },
  {
    id: 'thermobaric',
    kind: 'random',
    title: 'Thermobaric rocket launchers',
    favours: 'RU',
    text: 'TOS-1 launchers move up to the front and pound Ukrainian positions.',
    effects: [{ kind: 'modifier', days: 1, modifier: { kind: 'column', side: 'RU', columns: 1, label: 'TOS-1 barrage: +1 column' } }],
  },
  {
    id: 'dpr_mobilisation',
    kind: 'random',
    title: 'Forced mobilisation in the Donbas',
    favours: 'RU',
    text: 'The separatist republics press men off the streets into new battalions.',
    effects: [
      {
        kind: 'spawn',
        side: 'RU',
        at: ['donetsk', 'horlivka', 'luhansk', 'rostov'],
        unit: T('Mobilised reservists (DPR/LPR)', 'Mob DPR', 'motor', 3, 3, 5, 2, { shape: 'hex', bg: '#1b1b1b', fg: '#e0761b', mark: 'M' }),
      },
    ],
  },
  {
    id: 'field_repairs',
    kind: 'random',
    title: 'Field workshops',
    favours: 'RU',
    text: 'Repair crews bring broken-down vehicles back into line.',
    when: (s) => worn(s, 'RU'),
    effects: [{ kind: 'restore', side: 'RU', units: 1 }],
  },
];

function worn(state: GameState, side: Side): boolean {
  return state.units.some((u) => u.side === side && u.steps < u.maxSteps);
}

const BY_ID = new Map(EVENTS.map((e) => [e.id, e]));
export const eventDef = (id: string): GameEventDef => {
  const e = BY_ID.get(id);
  if (!e) throw new Error(`Unknown event ${id}`);
  return e;
};

export const eventsOn = (state: GameState) => state.options.events !== false;

function eventRand(state: GameState): number {
  const r = nextRandom(state.eventRng ?? (state.seed ^ 0x5bd1e995) >>> 0);
  state.eventRng = r.state;
  return r.value;
}

/** At dawn (after the day's actions are set): today's historical events, then maybe a random one. */
export function fireDawnEvents(state: GameState) {
  if (!eventsOn(state)) return;
  state.events ??= [];
  state.modifiers = (state.modifiers ?? []).filter((m) => m.untilDay >= state.day);
  const fired = new Set(state.events.map((e) => e.id));

  const today = EVENTS.filter((e) => e.kind === 'historical' && e.day === state.day && !fired.has(e.id) && (!e.when || e.when(state)));
  if (state.day >= 2 && eventRand(state) < RANDOM_EVENT_CHANCE) {
    const deck = EVENTS.filter((e) => e.kind === 'random' && !fired.has(e.id) && (!e.when || e.when(state)));
    if (deck.length) today.push(deck[Math.floor(eventRand(state) * deck.length)]);
  }
  for (const e of today) {
    // One decision at a time: a second one on the same day waits for tomorrow's draw.
    if (e.decision && state.decision) continue;
    const record = { day: state.day, id: e.id, results: [] as string[] };
    state.events.push(record);
    state.log.push({ day: state.day, text: `Event: ${e.title}${/[.?!”]$/.test(e.title) ? '' : '.'}`, kind: 'event' });
    if (e.effects) applyEffects(state, e.effects, record);
    if (e.decision) {
      state.decision = { eventId: e.id, side: e.decision.side, resume: state.active };
      state.active = e.decision.side;
    }
  }
}

/** The side answering a decision picks an option. */
export function decide(state: GameState, option: number) {
  const d = state.decision;
  if (!d) throw new Error('There is no decision to make.');
  const def = eventDef(d.eventId).decision!;
  const opt = def.options[option];
  if (!opt) throw new Error('No such option.');
  const record = [...(state.events ?? [])].reverse().find((e) => e.id === d.eventId)!;
  record.choice = option;
  state.log.push({ day: state.day, text: `${sideName(d.side)} decides: ${opt.label}.`, kind: 'event' });
  applyEffects(state, opt.effects, record);
  state.decision = null;
  state.active = d.resume;
  // If the side to resume has nothing left today (an action taken away), hand over.
  if (state.actionsLeft[state.active] <= 0 && state.actionsLeft[d.resume === 'RU' ? 'UA' : 'RU'] > 0) {
    state.active = d.resume === 'RU' ? 'UA' : 'RU';
  }
}

/** The computer's answer to a decision. */
export function botDecision(state: GameState): number {
  const def = eventDef(state.decision!.eventId).decision!;
  let best = 0;
  def.options.forEach((o, i) => {
    if (o.botScore > def.options[best].botScore) best = i;
  });
  return best;
}

/**
 * Apply effects and record what happened, in words. Under fog of war, a result
 * that names a unit the other side cannot see reads more vaguely for that side.
 */
function applyEffects(state: GameState, effects: EventEffect[], record: FiredEvent) {
  const out = record.results;
  const say = (text: string, secret?: { side: Side; node: string; text: string }) => {
    const from = secret && other(secret.side);
    if (secret && from && state.options.fog && !visibleNodes(state, from).has(secret.node)) {
      (record.masked ??= {})[out.length] = { from, text: secret.text };
      state.log.push({ day: state.day, text, kind: 'event', hiddenFrom: from });
      state.log.push({ day: state.day, text: secret.text, kind: 'event', onlyFor: from });
    } else {
      state.log.push({ day: state.day, text, kind: 'event' });
    }
    out.push(text);
  };
  const someUnit = (side: Side) => (side === 'RU' ? 'A Russian unit' : 'A Ukrainian unit');
  for (const ef of effects) {
    switch (ef.kind) {
      case 'actions': {
        const before = state.actionsLeft[ef.side];
        const after = Math.max(1, before + ef.n);
        state.actionsLeft[ef.side] = after;
        if (state.actionsAtDawn) state.actionsAtDawn[ef.side] = Math.max(1, state.actionsAtDawn[ef.side] + (after - before));
        if (after !== before) say(`${sideName(ef.side)} ${after > before ? 'gains' : 'loses'} ${plural(Math.abs(after - before), 'action')} today.`);
        break;
      }
      case 'logistics': {
        const before = state.logistics;
        state.logistics = Math.max(0, Math.min(LOGISTICS_MAX, state.logistics + ef.n));
        const d = state.logistics - before;
        say(d === 0 ? 'Russian Logistics unchanged.' : `Russian Logistics ${d > 0 ? '+' : '−'}${Math.abs(d)} (now ${state.logistics}).`);
        break;
      }
      case 'initiative': {
        state.initiative = Math.max(-3, Math.min(3, state.initiative + ef.n));
        say(`Initiative shifts toward ${ef.n > 0 ? 'Russia' : 'Ukraine'}.`);
        break;
      }
      case 'strike': {
        let pool = state.units.filter(
          (u) => u.side === ef.side && (!ef.at || ef.at.includes(u.node)) && (!ef.inUkraine || !GRAPH.has(u.node, 'foreign')),
        );
        if (ef.prefer) {
          const preferred = pool.filter((u) => ef.prefer!.includes(u.type));
          if (preferred.length) pool = preferred;
        }
        if (!pool.length) {
          const at = ef.at?.length === 1 ? ef.at[0] : undefined;
          say('The strike finds no target.', at ? { side: ef.side, node: at, text: 'What the strike hit is out of sight.' } : undefined);
          break;
        }
        const u = pool[Math.floor(eventRand(state) * pool.length)];
        const where = GRAPH.node(u.node).name;
        const name = u.short;
        const node = u.node;
        inflictLosses(state, [u], 1);
        say(u.steps > 0 ? `${name} loses a step at ${where}.` : `${name} is destroyed at ${where}.`, {
          side: ef.side,
          node,
          text: `${someUnit(ef.side)} is hit somewhere out of sight.`,
        });
        break;
      }
      case 'restore': {
        for (let i = 0; i < ef.units; i++) {
          const worn = mostWorn(state.units.filter((u) => u.side === ef.side));
          if (!worn) {
            if (i === 0) say(`Every ${sideName(ef.side) === 'Russia' ? 'Russian' : 'Ukrainian'} unit is already at full strength.`);
            break;
          }
          worn.steps++;
          say(`${worn.short} regains a step at ${GRAPH.node(worn.node).name}.`, {
            side: ef.side,
            node: worn.node,
            text: `${someUnit(ef.side)} out of sight regains a step.`,
          });
        }
        break;
      }
      case 'spawn': {
        // The first listed place with room, else the nearest open depot to the first.
        const node = ef.at.find((n) => arrivalNode(state, ef.side, n) === n) ?? arrivalNode(state, ef.side, ef.at[0]);
        if (!node) {
          say(`${ef.unit.name} cannot find a way in.`);
          break;
        }
        state.units.push(makeUnit(`u${state.nextUnitNumber++}`, { side: ef.side, node, unit: ef.unit }));
        say(`${ef.unit.name} arrives at ${GRAPH.node(node).name}.`, {
          side: ef.side,
          node,
          text: `${someUnit(ef.side)} arrives somewhere out of sight.`,
        });
        break;
      }
      case 'territorial': {
        const formed = spawnTerritorial(state);
        if (formed) say(`${formed.name} forms in ${GRAPH.node(formed.node).name}.`, { side: 'UA', node: formed.node, text: 'A new Territorial Defence brigade forms somewhere out of sight.' });
        else say('No city has room for another brigade.');
        break;
      }
      case 'modifier': {
        const m = { ...ef.modifier, untilDay: state.day + ef.days - 1 } as EventModifier;
        (state.modifiers ??= []).push(m);
        say(ef.days === 1 ? `${m.label} today.` : ef.days >= 14 ? `${m.label} from now on.` : `${m.label} until ${DATES[m.untilDay - 1]}.`);
        break;
      }
      case 'note':
        out.push(ef.text);
        break;
    }
  }
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Column shifts from events for an attack, with their labels. */
export function eventColumnShift(state: GameState, side: Side, from: string, target: string): { columns: number; labels: string[] } {
  let columns = 0;
  const labels: string[] = [];
  for (const m of state.modifiers ?? []) {
    if (m.kind !== 'column' || m.untilDay < state.day || m.side !== side) continue;
    if (m.from && !m.from.includes(from)) continue;
    if (m.into && !m.into.includes(target)) continue;
    columns += m.columns;
    labels.push(m.label);
  }
  return { columns, labels };
}

export const noAirSupport = (state: GameState) =>
  (state.modifiers ?? []).some((m) => m.kind === 'noAirSupport' && m.untilDay >= state.day);
