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
  /** CSS selector of the part of the screen this step is about. */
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
        <p>This panel keeps count. Russia wins the moment both are true.</p>
      </>
    ),
  },
  {
    title: 'Reading the counters',
    body: (
      <>
        <p>
          Each counter is a real formation: its own insignia on the left, a NATO symbol for its type (an oval for tanks, a cross for
          infantry), and pips down the right edge for its remaining strength steps. Red is Russia, blue is Ukraine.
        </p>
        <p>
          A gold bar means a unit is dug in. <b>T</b> means tired from attacking. Scroll to zoom, drag to pan.
        </p>
      </>
    ),
  },
  {
    title: 'Select a stack',
    body: <p>Click a location with red Russian counters, for example Belgorod, on the border north of Kharkiv. A box pops up beside it listing its units, ticked. Click the location again, or open map, to close it.</p>,
    task: { text: 'Click a location with Russian units.', done: (c) => c.selected.length > 0 || !!c.state.pending || ruDid(c, 'move', 'attack') },
  },
  {
    title: 'Move',
    body: (
      <p>
        Green rings show where the selected units can reach today. Untick units in the unit panel on the right to send only some of them. Click a green
        location to move. That uses one of your actions. If you left units behind, they can still head somewhere else in that same
        action; press “Done, the rest stay” when the stack has finished.
      </p>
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
        <p>A stack that moves next to the enemy may attack in the same action.</p>
      </>
    ),
    task: { text: 'Attack a red location (or press Next to skip).', done: (c) => ruDid(c, 'attack') },
  },
  {
    title: 'The day',
    focus: '.day-box',
    body: (
      <>
        <p>
          The sides take turns, one action each. How many actions each side gets depends on the <b>weather</b> (clear frozen ground is
          best; the spring mud is worst) and on <b>initiative</b>. Failed Russian attacks push initiative toward Ukraine.
        </p>
        <p>When you have nothing more to do, press “Pass for the rest of the day”. The day ends when both sides are done.</p>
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
          With fog of war on, enemy units you cannot see show only as <b>?</b>. Cut a city off on every side and its garrison fights at half
          strength: that is how Kyiv can fall.
        </p>
      </>
    ),
  },
  {
    title: 'What Ukraine does',
    focus: '.ticker',
    body: (
      <p>
        Ukraine digs in, blows bridges in your path and brings reinforcements every day (the ticker along the bottom of the map shows who arrives tomorrow and where). From day 6
        Western anti-tank weapons make Russian armour attacks weaker. The longer the war lasts, the harder it gets.
      </p>
    ),
  },
  {
    title: 'Mistakes and history',
    focus: '.buttons',
    body: (
      <p>
        Undo (Ctrl+Z) takes back moves until the other side acts. Attacks and dice rolls are final. The war diary records every action, and
        when the game ends you can watch a replay. “Rules & units” has the full rules and the order of battle.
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
    const el = document.querySelector(step.focus);
    el?.classList.add('tut-focus');
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return () => el?.classList.remove('tut-focus');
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
