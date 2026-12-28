import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GameState } from '../engine/types';

// A guided first game. The player commands Russia against an easy computer
// Ukraine; each step explains one part of the game, and the hands-on steps
// move on by themselves once the player has done the thing.

export const TUTORIAL_SEED = 20220224;

interface Ctx {
  state: GameState;
  selected: string[];
  /** History length when the step opened. */
  since: number;
}

interface Step {
  title: string;
  body: ReactNode;
  task?: { text: string; done: (c: Ctx) => boolean };
  /** CSS selector (or list) of the parts of the screen this step is about. */
  focus?: string;
}

const ruDid = (c: Ctx, ...types: string[]) =>
  c.state.history.slice(c.since).some((a) => types.includes(a.type)) || c.state.winner !== null;

const STEPS: Step[] = [
  {
    title: 'Fourteen Days',
    body: (
      <>
        <p>
          It is dawn on 24 February 2022. You command the Russian invasion. The game lasts fourteen days, to 9 March, one turn per day.
        </p>
        <p>
          Like the Battle of the Bulge, it is a race. Russia starts big and organised, Ukraine starts thin and surprised, but Ukrainian
          reinforcements arrive every day. Strike hard before the line stabilises. If Ukraine is still standing on day 14, Ukraine wins.
        </p>
      </>
    ),
  },
  {
    title: 'What Russia must take',
    focus: '.objectives',
    body: (
      <>
        <p>
          Russia must hold <b>every Donetsk and Luhansk objective</b> (◆ on the map) <b>and either</b> capture <b>Kyiv</b> (★) or take{' '}
          <b>every port</b> (⚓) to cut Ukraine off from the sea.
        </p>
        <p>The objectives box on the left keeps count. Russia wins the moment both are true.</p>
      </>
    ),
  },
  {
    title: 'Reading the map',
    body: (
      <>
        <p>
          Land Russia holds is shaded red. Under fog of war, enemy-held country you cannot see is darkened, and enemy stacks there
          show only as <b>?</b> until your units come close. Your own territory is never fogged.
        </p>
        <p>
          Roads set the pace. <b>Highways</b> (red-orange) cost 1 movement point (MP), <b>roads</b> (yellow) 2, and dashed <b>tracks</b>{' '}
          3, as does crossing a river. Scroll to zoom, drag to pan.
        </p>
      </>
    ),
  },
  {
    title: 'Reading the counters',
    body: (
      <>
        <p>
          Each counter is a real formation: its own insignia in the top left and a large NATO symbol for its type in the centre (an oval for
          tanks, a cross for infantry). Red is Russia, blue is Ukraine.
        </p>
        <p>
          Down the left edge, under the insignia, are its attack and defence. Both shrink with losses, and attack halves when the unit is tired from attacking.
          Hanging off the bottom are its hit points (strength steps): green when healthy, orange when worn, red when nearly gone, with
          grey segments for losses. Hover a stack to lay its cards out side by side, with each unit's name, movement points and whether
          it is dug in or encircled.
        </p>
      </>
    ),
  },
  {
    title: 'Select a stack',
    focus: '.unit-panel .selection',
    body: (
      <p>
        Click a location with red Russian counters, for example Belgorod, on the border north of Kharkiv. A box on the right lists
        every unit there with its strength, and the orders you can give them. Hovering a location shows a short summary. Click the
        location again, or open map, to close it.
      </p>
    ),
    task: { text: 'Click a location with Russian units.', done: (c) => c.selected.length > 0 || !!c.state.pending || ruDid(c, 'move', 'attack') },
  },
  {
    title: 'Move',
    focus: '.unit-panel .selection',
    body: (
      <>
        <p>
          Green rings show where the selected units can reach today, each with its cost in MP. Hover one to see the route drawn and what
          each stretch of road costs. Click it to move. That uses one of your actions.
        </p>
        <p>
          Untick units in that box to send only some of them. The ones left behind can still head somewhere else in that same
          action; press “Done, the rest stay” when the stack has finished.
        </p>
      </>
    ),
    task: { text: 'Move a stack to a green location.', done: (c) => ruDid(c, 'move', 'airdrop', 'attack') },
  },
  {
    title: 'Attack',
    body: (
      <>
        <p>
          Red rings are enemy positions your selection can attack. Hover one to see the odds: attack against defence, the column on the
          results table, and what each roll of the die does. Cities double or add half to the defence.
        </p>
        <p>
          A stack that moves next to the enemy may attack in the same action, and your units already there that have not acted can join in. Each battle plays out roll by roll on the battle screen;
          press Continue when you have seen it.
        </p>
      </>
    ),
    task: { text: 'Attack a red location (or press Next to skip).', done: (c) => ruDid(c, 'attack') },
  },
  {
    title: 'Dig in and retreat',
    focus: '.unit-panel .selection',
    body: (
      <>
        <p>
          <b>Dig in</b> is a free order. The units are dug in from dusk the next day if they stay put, and attacks on them are one column
          worse. Moving or attacking loses it, and moving out costs a movement point; defending does not.
        </p>
        <p>
          <b>Retreat</b> pulls a stack back one road and costs an action. Careful: any unit that leaves a place next to the enemy, by
          retreat or ordinary move, draws a free hit, one die per enemy location next door, losing a step on a 5 or 6.
        </p>
      </>
    ),
  },
  {
    title: 'The day',
    focus: '.date-corner, .day-box, .weather-box',
    body: (
      <>
        <p>
          The sides take turns, one action each. How many actions each side gets depends on the <b>weather</b> and on <b>initiative</b>, and Russia gets extra actions on day 1 for its opening strike.
          The weather card lists today's effects and the odds for tomorrow; clear frozen ground is best, the spring mud is worst. Failed
          Russian attacks push initiative toward Ukraine.
        </p>
        <p>
          Initiative is also something to spend. While you hold it, the turn box lets you <b>push</b> an attack (+1 column) or{' '}
          <b>seize the moment</b> (two actions in a row). Each step spent moves the track toward the enemy, so you get one action
          fewer tomorrow.
        </p>
        <p>
          The bar beside the date shows the hour: each action moves the day from dawn toward dusk. When you have nothing more to do,
          press “Pass for the rest of the day”. The day ends when both sides are done.
        </p>
        <p>
          From day 2, <b>events</b> pop up at dawn: history (Snake Island, the 64 km convoy) and the fortunes of war (drone strikes,
          fuel shortages, partisans). Some ask you to decide. Lasting effects show under the weather.
        </p>
      </>
    ),
  },
  {
    title: 'Supply and Logistics',
    focus: '.logistics',
    body: (
      <>
        <p>
          Attacks far from the Russian border cost <b>Logistics</b>, which refill a little each dawn. Run dry and Russia loses initiative.
          Units cut off from their side's depots are out of supply and cannot attack.
        </p>
        <p>
          Cut a place off on every side and its units are marked <b>ENCIRCLED</b> and defend at half strength. A surrounded city feeds
          only its own garrison, not the country around it. That is how Kyiv can fall.
        </p>
      </>
    ),
  },
  {
    title: 'What Ukraine does',
    focus: '.ticker',
    body: (
      <p>
        Ukraine digs in, blows bridges in your path and brings reinforcements every day (the panel along the bottom of the map shows who
        arrives tomorrow; hover a place name to find it). From day 6 Western anti-tank weapons make Russian armour attacks weaker. The
        longer the war lasts, the harder it gets.
      </p>
    ),
  },
  {
    title: 'Western support',
    focus: '.support',
    body: (
      <p>
        Every city you take outside the Donbas lowers <b>Western support</b> for Ukraine, major cities most of all. While it is low,
        Ukraine gets no aid, runs short of ammunition (+1 column to all your attacks) and in the end loses an action a day. While it is
        high, Ukraine gets an extra action and its units recover faster. Support rises on days you take no such city, and on days you
        lose a unit. So a drive on Kharkiv or Mykolaiv also weakens Kyiv.
      </p>
    ),
  },
  {
    title: 'Mistakes and history',
    focus: '.turn-buttons, .diary-box, .menu-box',
    body: (
      <p>
        Undo (Ctrl+Z) takes back moves until the other side acts. Attacks and dice rolls are final. The war diary records every action, and
        when the game ends you can watch a replay. “Rules & units”, in the menu at the top right, has the full rules and the order of battle.
      </p>
    ),
  },
  {
    title: 'Your war',
    body: (
      <p>
        That is everything. Keep playing this game against an easy computer, or start a new one from the New game button: play either side,
        choose the computer's difficulty, or play two players on one screen.
      </p>
    ),
  },
];

export function Tutorial({ state, selected, onExit }: { state: GameState; selected: string[]; onExit: () => void }) {
  const [i, setI] = useState(0);
  const since = useRef(state.history.length);
  const step = STEPS[i];
  const done = step.task ? step.task.done({ state, selected, since: since.current }) : false;

  const go = (n: number) => {
    since.current = state.history.length;
    setI(n);
  };

  // Hands-on steps move on by themselves, after a beat so the player sees the tick.
  useEffect(() => {
    if (!done || i >= STEPS.length - 1) return;
    const t = setTimeout(() => go(i + 1), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, i]);

  useEffect(() => {
    if (!step.focus) return;
    const els = [...document.querySelectorAll(step.focus)];
    els.forEach((el) => el.classList.add('tut-focus'));
    els[0]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return () => els.forEach((el) => el.classList.remove('tut-focus'));
  }, [step.focus]);

  return (
    <div className="tutorial" role="dialog" aria-label="Tutorial">
      <div className="step-count">
        Tutorial · {i + 1} of {STEPS.length}
      </div>
      <h3>{step.title}</h3>
      {step.body}
      {step.task && <p className={`task ${done ? 'done' : ''}`}>{done ? '✓ Done' : step.task.text}</p>}
      <div className="buttons">
        <button onClick={onExit}>{i === STEPS.length - 1 ? 'Close' : 'Leave tutorial'}</button>
        <span>
          {i > 0 && <button onClick={() => go(i - 1)}>Back</button>}{' '}
          {i < STEPS.length - 1 && (
            <button className={!step.task || done ? 'on' : ''} onClick={() => go(i + 1)}>
              Next
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
