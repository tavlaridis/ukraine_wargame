import { useState } from 'react';
import { REINFORCEMENTS, SETUP, TD_BADGE, TD_STATS, TERRITORIAL_DEFENCE, makeUnit, type Placement } from '../data/units';
import { GRAPH } from '../engine/graph';
import { EVENTS, RANDOM_EVENT_CHANCE } from '../engine/events';
import {
  AIRDROP_RANGE,
  AIRFIELD_DROP_RANGE,
  DATES,
  DEMOLITION_CHARGES,
  DEMOLITION_FIRST_DAY,
  LOGISTICS_DAILY,
  LOGISTICS_FAR_RANGE,
  LOGISTICS_FREE_RANGE,
  LOGISTICS_MAX,
  LOGISTICS_START,
  REPAIR_COST,
  RU_AIR_RECON_RANGE,
  INITIATIVE_DRIFT_DAYS,
  INITIATIVE_PUSH_COLUMNS,
  OPENING_STRIKE_ACTIONS,
  LAST_DAY,
  PURSUIT_HIT_ROLL,
  RU_SUPPLY_RANGE,
  STACK_LIMIT,
  SUPPORT,
  WEATHER_INFO,
  WESTERN_AID_DAY,
  DUG_IN_MOVE_PENALTY,
} from '../engine/rules';
import type { Side, Unit } from '../engine/types';
import { COUNTER_H, COUNTER_W, Counter, HP_BAR_H, TypeSymbol } from './Counter';
import { EDGE_STYLE } from './MapView';

type Tab = 'rules' | 'oob' | 'reinforcements' | 'key';

const TABS: [Tab, string][] = [
  ['rules', 'How to play'],
  ['oob', 'Order of battle'],
  ['reinforcements', 'Reinforcements'],
  ['key', 'Map & counter key'],
];

export function Rules({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('rules');
  return (
    <div className="overlay" onClick={onClose}>
      <div className="rules" onClick={(e) => e.stopPropagation()}>
        <nav className="tabs">
          {TABS.map(([id, label]) => (
            <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
          <button className="close" onClick={onClose}>
            Close
          </button>
        </nav>
        {tab === 'rules' && <HowToPlay />}
        {tab === 'oob' && <OrderOfBattle />}
        {tab === 'reinforcements' && <Reinforcements />}
        {tab === 'key' && <Key />}
      </div>
    </div>
  );
}

function HowToPlay() {
  return (
    <>
      <h2>How to play</h2>
      <p>
        24 February 2022. Russia has {LAST_DAY} days to win a decisive victory before Ukraine stabilises and the war becomes a
        battle of attrition. Play against the computer, or share this screen and pass it back and forth.
      </p>
      <h3>Victory</h3>
      <ul>
        <li>
          <b>Russia</b> wins at any dusk if it holds every <b>Donetsk & Luhansk objective (◆)</b> <i>and</i> either{' '}
          <b>Kyiv (★)</b> or <b>every port (⚓)</b>.
        </li>
        <li>
          <b>Ukraine</b> wins if Russia has not done so by the end of day {LAST_DAY} ({DATES[LAST_DAY - 1]}).
        </li>
      </ul>
      <h3>A day</h3>
      <ul>
        <li>Dawn: weather is rolled, reinforcements and Territorial Defence brigades appear.</li>
        <li>
          Actions: the side with the initiative acts first, then the sides alternate. One action = pick units on one location
          and move them, attack with them, or move and then attack. The stack may split: the units left behind can move or
          attack somewhere else as part of the same action. Units that move next to the enemy may attack at once, and any units
          already on that location that have not acted today can join the attack. Each unit acts once per day.
        </li>
        <li>Dusk: units out of supply lose a step (unless in a city), rested units recover, victory is checked.</li>
      </ul>
      <h3>Weather and initiative</h3>
      <ul>
        {Object.values(WEATHER_INFO).map((w) => (
          <li key={w.label}>
            <b>{w.label}</b>: {w.actions} actions each. {w.note}
          </li>
        ))}
        <li>
          The side with the initiative gets +1 action per point. It starts at Russia +3. Taking cities and destroying units
          pull it your way; failed attacks, losses and supply problems push it away. It drifts toward Ukraine on days{' '}
          {INITIATIVE_DRIFT_DAYS.join(', ')} as the shock wears off.
        </li>
        <li>
          <b>Spending initiative.</b> The side holding the initiative may spend it, one step at a time, on its own turn. Each step
          spent moves the track one step toward the enemy, so it costs an action tomorrow (and perhaps the first move).
          <ul>
            <li>
              <b>Push an attack</b>: +{INITIATIVE_PUSH_COLUMNS} column on one attack.
            </li>
            <li>
              <b>Seize the moment</b>: take your next two actions in a row, before the enemy can answer (needs two actions left).
            </li>
          </ul>
        </li>
        <li>
          Opening strike: on day 1 Russia gets {OPENING_STRIKE_ACTIONS} extra actions, the planned first blow before Ukraine can react.
        </li>
      </ul>
      <h3>Movement</h3>
      <ul>
        <li>Highway costs 1 MP, road 2, minor road 3, river crossing 3. Units moving together use the slowest unit's MP.</li>
        <li>
          Moving next to an enemy unit, or into an enemy-held city, ends movement. Max {STACK_LIMIT} units per location.
        </li>
        <li>Russia, Belarus and Crimea are closed to Ukraine: its units can neither move nor attack into them.</li>
        <li>
          Airborne units can make one air assault per game (clear or overcast weather): up to {AIRDROP_RANGE} links away, or
          onto an airfield (✈) up to {AIRFIELD_DROP_RANGE} links away, never into a city.
        </li>
      </ul>
      <h3>Combat</h3>
      <ul>
        <li>
          Attack strength vs defence strength gives an odds column (hover a red target to see it). One die decides losses
          and whether the defender retreats. If the location is emptied, the attackers advance into it.
        </li>
        <li>
          Every battle opens the battle screen, which plays it out roll by roll: the odds, the die on the results table, each
          step lost and each retreat. Play goes on only once you press Continue.
        </li>
        <li>
          Cities ×1.5 defence, Kyiv/Kharkiv/Odesa/Dnipro ×2, river crossings ×1.5. City defenders ignore retreat results unless
          attacked at 3:1 or better (4:1 for major cities), so a city falls only when its garrison is destroyed or overwhelmed.
          Encircled defenders get no such protection.
        </li>
        <li>
          <b>Retreat:</b> units next to the enemy can pull back one road to a location their side holds. It costs an action, and
          weather and road type do not stop it (a blown bridge does).
        </li>
        <li>
          <b>Free hit on units pulling out:</b> whenever units leave a location next to the enemy, by a retreat order or an
          ordinary move, every enemy-held location next to it rolls one die. Each {PURSUIT_HIT_ROLL} or more costs the
          departing stack a step (biggest unit first). Air assaults fly out and are exempt; attackers advancing into a position
          they took are not leaving contact.
        </li>
        <li>Russia gets +1 column of air support in clear weather. Units that attacked are tired (half attack) until they rest a day.</li>
        <li>
          <b>Digging in</b> is a free order: it costs no action. Units are dug in from dusk the day after the order (−1 column to
          attack them). Moving, retreating or attacking loses it; defending does not, even with losses. Climbing out of the
          trenches costs {DUG_IN_MOVE_PENALTY} MP on the move that leaves. Encircled units cannot dig
          in. From day {WESTERN_AID_DAY}, Western anti-tank weapons give −1 column against attacks that include a
          Russian tank formation, unless Western support is fading.
        </li>
      </ul>
      <h3>Supply</h3>
      <ul>
        <li>
          Russian units must be within {RU_SUPPLY_RANGE} links of a border depot; Ukrainian units need a path to the western
          rear. A held major city keeps only its own garrison supplied, so a pocket around Kharkiv or Dnipro is still cut off. Supply cannot pass enemy units or enemy-held cities, so bypassed cities choke the advance.
        </li>
        <li>Out-of-supply units cannot attack.</li>
        <li>
          <b>Encirclement.</b> Defenders cut off from their home supply (Russian depots, the Ukrainian western rear) fight at
          half defence, cannot dig in and cannot refuse a retreat. A major city feeds its own garrison, but if Russia sits on
          every road into it, it is under siege. Keep a road into Kyiv open.
        </li>
      </ul>
      <h3>Russian Logistics</h3>
      <ul>
        <li>
          Russia starts with {LOGISTICS_START} Logistics points and gains {LOGISTICS_DAILY} each dawn (at most {LOGISTICS_MAX}).
        </li>
        <li>
          Attacking a location more than {LOGISTICS_FREE_RANGE} road from a Russian depot costs 1 point, more than{' '}
          {LOGISTICS_FAR_RANGE} roads costs 2. Without the points, the attack cannot be made. The odds pop-up shows the cost.
        </li>
        <li>If the pool runs dry, initiative shifts one step toward Ukraine at dusk.</li>
      </ul>
      <h3>Bridges</h3>
      <ul>
        <li>
          From day {DEMOLITION_FIRST_DAY}, a Ukrainian unit on a location it holds can blow a river bridge (◆) next to it, as its
          action. Ukraine has {DEMOLITION_CHARGES} charges per game.
        </li>
        <li>
          A blown bridge (✕) closes the road to supply, retreats and heavy units. Foot units can still cross by boat, but it takes
          their whole move. Attacks across it are made as across any river.
        </li>
        <li>Russian engineers can throw a pontoon bridge over a blown bridge whose far side is free of enemy units: one action and {REPAIR_COST} Logistics.</li>
      </ul>
      <h3>Fog of war</h3>
      <ul>
        <li>
          You always see where enemy stacks are, but you can only identify units on land you hold or next to your own units; others show as “?”. Russia sees
          everything on day 1, and in clear weather its air reconnaissance sees {RU_AIR_RECON_RANGE} roads out.
        </li>
        <li>The war diary only shows the enemy moves you could see. After the game, the replay shows everything.</li>
        <li>With two players and fog on, a hand-over screen hides the map each time the turn passes to the other side.</li>
      </ul>
      <h3>Undo</h3>
      <ul>
        <li>
          You can take back your moves (Undo button or Ctrl+Z) until the other side acts. Attacks, anything that rolled dice
          or ended the day, and moves that revealed enemy units cannot be undone.
        </li>
        <li>Against the computer, a quiet reply by the computer does not lock in your move; undoing takes back both.</li>
      </ul>
      <h3>Reinforcements</h3>
      <ul>
        <li>
          Scheduled formations arrive at dawn (see the Reinforcements tab). If their arrival point is lost or full, they enter
          at the nearest open depot of their side instead.
        </li>
        <li>
          From day 2, one Territorial Defence brigade forms each dawn in the next listed city Ukraine still holds. If that city is full,
          its brigade waits until there is room and the next one forms instead.
        </li>
      </ul>
      <h3>Western support</h3>
      <ul>
        <li>
          How willing the West is to back Ukraine, from 0 to {SUPPORT.max}. It starts at {SUPPORT.start}. Every city outside the Donbas
          that falls to Russia costs {SUPPORT.city}, or {SUPPORT.majorCity} for a major city (Kyiv, Kharkiv, Dnipro, Odesa). Retaking it
          wins the same back.
        </li>
        <li>Support never falls by more than {SUPPORT.dailyFall} in a day, however many cities go.</li>
        <li>
          At dusk it rises by {SUPPORT.quietDay} if no such city fell that day, and by {SUPPORT.victoryDay} if a Russian unit was destroyed.
        </li>
        <li>
          <b>Strong</b> ({SUPPORT.strongFrom} or more): Ukraine gets {SUPPORT.actions.strong} more action a day. From day{' '}
          {SUPPORT.aidFirstDay}, aid gives {SUPPORT.aid.strong} steps back to the most worn-down units each dawn. Units cut off from the
          western rear get none.
        </li>
        <li>
          <b>Steady</b> ({SUPPORT.steadyFrom} to {SUPPORT.strongFrom - 1}): aid of {SUPPORT.aid.steady} steps each dawn.
        </li>
        <li>
          <b>Wavering</b> ({SUPPORT.waveringFrom} to {SUPPORT.steadyFrom - 1}): no aid, and scheduled brigades arrive {SUPPORT.brigadeShortfall}{' '}
          step short. From day {SUPPORT.shortageFirstDay} ammunition runs low: every Russian attack gets +{SUPPORT.shortageColumns} column.
        </li>
        <li>
          <b>Fading</b> (below {SUPPORT.waveringFrom}): as wavering, and Ukraine has {-SUPPORT.actions.fading} action a day fewer, no
          Territorial Defence brigade forms at dawn and the anti-tank weapons no longer slow Russian armour.
        </li>
      </ul>
      <h3>Events</h3>
      <ul>
        <li>
          Events pop up at dawn (they can be switched off when starting a new game). Historical events happen on their day,
          some only if the situation matches history (Kherson must have fallen for “Kherson falls”).
        </li>
        <li>
          From day 2, each dawn has a {Math.round(RANDOM_EVENT_CHANCE * 100)}% chance of one random event, the fortunes of war:
          drone and missile strikes, fuel shortages, partisans, jamming and more. Each happens at most once a game, and about
          as many help Russia as help Ukraine.
        </li>
        <li>
          Some events are decisions: the side named picks one of two options before anyone acts that day. Decisions cannot be
          undone. Lasting effects are listed under the weather card, top left.
        </li>
      </ul>
      <EventList />
      <h3>Controls</h3>
      <ul>
        <li>Scroll to zoom, drag to pan, ⤢ shows the whole map.</li>
        <li>New game lets you play Russia or Ukraine against the computer (the default is Russia against a computer Ukraine) or two players on one screen, with or without fog of war.</li>
        <li>
          Against the computer, choose its difficulty. <b>Normal</b> is the balanced game. On <b>Easy</b> the computer plays more loosely and
          cautiously and gets one action a day fewer; on <b>Hard</b> it gets one extra action a day. Difficulty never changes the rules for
          you or for two-player games.
        </li>
        <li>The <b>Tutorial</b> button starts a guided first game as Russia against an easy computer. The speaker button turns sound on and off.</li>
        <li>The game autosaves in this browser. Save to file / Load file keeps a game to send or continue elsewhere.</li>
      </ul>
    </>
  );
}

const unitFor = (p: Placement, i: number): Unit => makeUnit(`oob${i}`, p);

function MiniCounter({ unit }: { unit: Unit }) {
  return (
    <svg width={COUNTER_W + 2} height={COUNTER_H + HP_BAR_H + 2} className="mini-counter">
      <Counter unit={unit} x={1} y={1} />
    </svg>
  );
}

function UnitLine({ unit, where }: { unit: Unit; where: string }) {
  return (
    <tr>
      <td>
        <MiniCounter unit={unit} />
      </td>
      <td>
        <div className="unit-name">{unit.name}</div>
        <div className="unit-stats">
          Att {unit.attack} · Def {unit.defence} · MP {unit.mp} · {unit.maxSteps} steps
        </div>
      </td>
      <td className="where">{where}</td>
    </tr>
  );
}

function OrderOfBattle() {
  const bySide = (side: Side) => {
    const groups = new Map<string, Placement[]>();
    for (const p of SETUP.filter((x) => x.side === side)) groups.set(p.axis, [...(groups.get(p.axis) ?? []), p]);
    return [...groups];
  };
  let i = 0;
  return (
    <>
      <h2>Order of battle, 24 February 2022</h2>
      <p className="hint">
        Formation names are historical; strengths are game values. Insignia are our own designs, so each counter is easy to
        tell apart on the map. Russian counters are armies, corps and divisions; Ukrainian counters are brigades.
      </p>
      <div className="oob-columns">
        {(['RU', 'UA'] as Side[]).map((side) => (
          <div key={side}>
            <h3>{side === 'RU' ? 'Russia and proxies' : 'Ukraine'}</h3>
            {bySide(side).map(([axis, list]) => (
              <table key={axis} className="oob">
                <caption>{axis}</caption>
                <tbody>
                  {list.map((p) => (
                    <UnitLine key={p.unit.name} unit={unitFor(p, i++)} where={GRAPH.node(p.node).name} />
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

function Reinforcements() {
  const days = [...new Set(REINFORCEMENTS.map((r) => r.day))].sort((a, b) => a - b);
  const td: Unit = makeUnit('td', {
    side: 'UA',
    node: 'kyiv',
    unit: { name: 'Territorial Defence brigade', short: 'TD', badge: TD_BADGE, ...TD_STATS },
  });
  return (
    <>
      <h2>Reinforcement schedule</h2>
      <p className="hint">
        Russia has almost everything on the board on day 1. Ukraine was caught by surprise: most of its brigades join the
        fight over the first week, and Russia is racing to win before they arrive.
      </p>
      <table className="oob">
        <tbody>
          {days.map((d) =>
            REINFORCEMENTS.filter((r) => r.day === d).map((r, i) => (
              <UnitLine
                key={r.unit.name}
                unit={makeUnit(`r${d}${i}`, r)}
                where={`Day ${d} (${DATES[d - 1]}) at ${GRAPH.node(r.node).name}`}
              />
            )),
          )}
        </tbody>
      </table>
      <h3>Territorial Defence</h3>
      <table className="oob">
        <tbody>
          <UnitLine unit={td} where="One per dawn from day 2" />
        </tbody>
      </table>
      <p>
        Order of formation (cities that have fallen are skipped; a full city's brigade waits for room):{' '}
        {TERRITORIAL_DEFENCE.map((t) => `${t.short} ${GRAPH.node(t.node).name}`).join(' · ')}.
      </p>
    </>
  );
}

const SAMPLE_TYPES: Unit['type'][] = ['armour', 'mech', 'motor', 'airborne', 'marines', 'guard', 'territorial'];
const TYPE_NAMES: Record<Unit['type'], string> = {
  armour: 'Armour',
  mech: 'Mechanised',
  motor: 'Motor rifle / motorised',
  airborne: 'Airborne / air assault',
  marines: 'Marines / naval infantry',
  guard: 'National Guard / Rosgvardia',
  territorial: 'Territorial Defence',
};

function Key() {
  const base = makeUnit('k', SETUP[9]);
  // One step lost, so the key shows a hollow box and lowered attack and defence.
  const sample = { ...base, steps: base.maxSteps - 1 };
  return (
    <>
      <h2>Map and counter key</h2>
      <h3>Counters</h3>
      <div className="key-counter">
        <svg width={COUNTER_W * 3 + 4} height={(COUNTER_H + HP_BAR_H) * 3 + 4}>
          <g transform="scale(3)">
            <Counter unit={sample} x={0.5} y={0.5} />
          </g>
        </svg>
        <ul>
          <li>Top left: the formation's insignia.</li>
          <li>Left edge, below it: attack over defence. Both shrink as the unit loses steps, and attack halves when it is tired.</li>
          <li>Centre: unit type (NATO-style symbol).</li>
          <li>Hanging off the bottom: hit points (strength steps), one segment each; grey segments are losses. The bar is green when healthy, orange when worn and red when nearly destroyed. At none left the unit is destroyed.</li>
          <li>Hover a counter to lay its stack out as cards with full unit names, movement points and status (dug in, encircled, out of supply).</li>
        </ul>
      </div>
      <table className="oob">
        <tbody>
          {SAMPLE_TYPES.map((t) => (
            <tr key={t}>
              <td>
                <svg width={34} height={24}>
                  <rect width={34} height={24} rx={3} fill="#555" />
                  <TypeSymbol unit={{ ...sample, type: t }} x={6} y={5} w={22} h={14} stroke="#fff" />
                </svg>
              </td>
              <td>{TYPE_NAMES[t]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Map</h3>
      <table className="oob">
        <tbody>
          {(['highway', 'road', 'minor', 'crossing'] as (keyof typeof EDGE_STYLE)[]).map((t) => {
            const s = EDGE_STYLE[t];
            return (
              <tr key={t}>
                <td>
                  <svg width={60} height={16}>
                    {s.casing && <line x1={4} y1={8} x2={56} y2={8} stroke={s.casing} strokeWidth={s.casingWidth} strokeLinecap="round" />}
                    <line x1={4} y1={8} x2={56} y2={8} stroke={s.fill} strokeWidth={s.width} strokeDasharray={s.dash} strokeLinecap="round" />
                    {s.centre && <line x1={4} y1={8} x2={56} y2={8} stroke={s.centre} strokeWidth={1} strokeDasharray="7 6" />}
                    {t === 'crossing' && <rect x={25} y={3} width={10} height={10} fill="#6fa3c4" stroke="#2c5d7c" transform="rotate(45 30 8)" />}
                  </svg>
                </td>
                <td>
                  {t === 'highway' && 'Highway: 1 MP in any weather, open to every unit'}
                  {t === 'road' && 'Road: 2 MP (3 in rain), closed to heavy units in mud'}
                  {t === 'minor' && 'Minor road: 3 MP, closed to heavy units in rain and mud'}
                  {t === 'crossing' && 'River crossing (bridge): 3 MP (4 in rain), closed to heavy units in mud, defence ×1.5'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul>
        <li>Ring colour shows who holds a location: blue Ukraine, red Russia. Large rings are cities; a double ring is a major city.</li>
        <li>A dashed outer circle marks a supply source. ✈ marks an airfield.</li>
        <li>★ Kyiv, ⚓ port, ◆ Donetsk/Luhansk objective.</li>
        <li>Hatched areas were held by Russia and its proxies before 24 February 2022 (Crimea and parts of the Donbas).</li>
      </ul>
      <p className="hint">Background geography: Natural Earth (public domain).</p>
    </>
  );
}

/** Every event in the game, historical by day, then the random ones. */
function EventList() {
  const historical = EVENTS.filter((e) => e.kind === 'historical');
  const random = EVENTS.filter((e) => e.kind === 'random');
  return (
    <details>
      <summary>All events</summary>
      <table className="oob">
        <tbody>
          {historical.map((e) => (
            <tr key={e.id}>
              <td>Day {e.day}</td>
              <td>
                <b>{e.title}</b>
                {e.decision ? ` (${e.decision.side === 'RU' ? 'Russian' : 'Ukrainian'} decision)` : ''}
              </td>
            </tr>
          ))}
          {random.map((e) => (
            <tr key={e.id}>
              <td>Random</td>
              <td>
                <b>{e.title}</b> (helps {e.favours === 'RU' ? 'Russia' : 'Ukraine'})
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
