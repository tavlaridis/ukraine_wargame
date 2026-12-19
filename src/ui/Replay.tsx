import { useEffect, useMemo, useState } from 'react';
import { sideName } from '../engine/game';
import { GRAPH } from '../engine/graph';
import { buildReplay } from '../engine/replay';
import { DATES, LAST_DAY, WEATHER_INFO } from '../engine/rules';
import { WeatherIcon } from './Weather';
import type { Action, GameState } from '../engine/types';
import { Board } from './Board';
import { eventDef } from '../engine/events';

const NONE = new Set<string>();

function describe(action: Action | null, before: GameState | null): string {
  if (!action || !before) return 'Opening positions, 24 February.';
  const side = sideName(before.active);
  const unit = (id: string) => before.units.find((u) => u.id === id)?.short ?? id;
  switch (action.type) {
    case 'move':
      return `${side} moves ${action.unitIds.map(unit).join(', ')} to ${GRAPH.node(action.to).name}.`;
    case 'attack':
      return `${side} ${action.push ? 'spends initiative and pushes an attack on' : 'attacks'} ${GRAPH.node(action.target).name}.`;
    case 'airdrop':
      return `${side} air assault on ${GRAPH.node(action.to).name}.`;
    case 'demolish':
      return `${side} blows a bridge.`;
    case 'repair':
      return `${side} builds a pontoon bridge.`;
    case 'digIn':
      return `${side} orders ${action.unitIds.map(unit).join(', ')} to dig in.`;
    case 'retreat':
      return `${side} pulls ${action.unitIds.map(unit).join(', ')} back to ${GRAPH.node(action.to).name}.`;
    case 'endActivation':
      return `${side} does not attack.`;
    case 'finishStack':
      return `${side} leaves the rest of the stack in place.`;
    case 'seize':
      return `${side} spends initiative to act twice in a row.`;
    case 'pass':
      return `${side} passes.`;
    case 'decide': {
      const d = before.decision ? eventDef(before.decision.eventId).decision : undefined;
      return `${side} decides: ${d?.options[action.option]?.label ?? 'an event'}.`;
    }
  }
}

/** Step through a finished game, action by action, with everything revealed. */
export function Replay({ final, onExit }: { final: GameState; onExit: () => void }) {
  const frames = useMemo(() => buildReplay(final), [final]);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing || !frames) return;
    if (i >= frames.length - 1) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setI(i + 1), 350);
    return () => clearTimeout(t);
  }, [playing, i, frames]);

  if (!frames) {
    return (
      <div className="replay-error">
        <p>This game cannot be replayed: it was saved before replays were recorded.</p>
        <button onClick={onExit}>Back</button>
      </div>
    );
  }

  const frame = frames[i];
  const s = frame.state;
  const lines = final.log.slice(frame.logFrom, frame.logTo).filter((e) => !e.onlyFor);
  const dayStart = (d: number) => frames.findIndex((f) => f.state.day === d);
  const jumpDay = (d: number) => {
    const idx = dayStart(Math.max(1, Math.min(LAST_DAY, d)));
    if (idx >= 0) setI(idx);
  };

  return (
    <div className="layout">
      <div className="map-area">
        <Board
          state={s}
          viewer={null}
          selectedNode={frame.action && 'to' in frame.action ? frame.action.to : frame.action?.type === 'attack' ? frame.action.target : null}
          selectedUnits={[]}
          moveTargets={NONE}
          attackTargets={NONE}
          dropTargets={NONE}
          onNodeClick={() => {}}
          onHover={() => {}}
        />
      </div>
      <aside className="panel">
        <header className="day-box">
          <div className="day">
            Replay · Day {s.day} <span className="date">{DATES[s.day - 1]} 2022</span>
          </div>
          <div className="weather"><WeatherIcon weather={s.weather} size={20} /> {WEATHER_INFO[s.weather].label}</div>
          <div>
            Step {i} of {frames.length - 1}
          </div>
        </header>
        <div className="buttons wrap">
          <button onClick={() => jumpDay(s.day - 1)} disabled={s.day === 1}>
            ⏮ Day
          </button>
          <button onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}>
            ◀ Step
          </button>
          <button onClick={() => setPlaying(!playing)}>{playing ? '⏸ Pause' : '▶ Play'}</button>
          <button onClick={() => setI(Math.min(frames.length - 1, i + 1))} disabled={i === frames.length - 1}>
            Step ▶
          </button>
          <button onClick={() => jumpDay(s.day + 1)} disabled={dayStart(s.day + 1) < 0}>
            Day ⏭
          </button>
        </div>
        <input
          className="scrub"
          type="range"
          min={0}
          max={frames.length - 1}
          value={i}
          onChange={(e) => setI(Number(e.target.value))}
        />
        <section className="selection">
          <h3>{describe(frame.action, i > 0 ? frames[i - 1].state : null)}</h3>
          <ul className="replay-lines">
            {lines.map((l, k) => (
              <li key={k} className={l.kind ?? ''}>
                {l.text}
              </li>
            ))}
          </ul>
        </section>
        {final.winner && (
          <p className="hint">
            Result: {sideName(final.winner)} won. {final.winReason}
          </p>
        )}
        <footer className="footer">
          <button onClick={onExit}>Back to the game</button>
        </footer>
      </aside>
    </div>
  );
}
