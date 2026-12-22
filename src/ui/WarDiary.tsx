import { useState } from 'react';
import { logFor } from '../engine/game';
import { DATES } from '../engine/rules';
import type { GameState, Side } from '../engine/types';

/** The turn log, grouped by day, newest first. Under fog it shows only what the viewer saw. */
export function WarDiary({ state, viewer }: { state: GameState; viewer: Side | null }) {
  const [filter, setFilter] = useState<'all' | 'combat'>('all');
  // Days the reader has opened or closed by hand; today is open by default.
  const [toggled, setToggled] = useState<Set<number>>(new Set());
  const entries = logFor(state, viewer).filter((e) => filter === 'all' || e.kind === 'combat' || e.kind === 'day');
  const days = [...new Set(entries.map((e) => e.day))].sort((a, b) => b - a);
  const isOpen = (d: number) => (d === state.day) !== toggled.has(d);
  const toggle = (d: number) =>
    setToggled((t) => {
      const n = new Set(t);
      if (n.has(d)) n.delete(d);
      else n.add(d);
      return n;
    });
  return (
    <div className="diary">
      <h3>
        War diary{' '}
        <span className="log-filter">
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
            All
          </button>
          <button className={filter === 'combat' ? 'on' : ''} onClick={() => setFilter('combat')}>
            Combat
          </button>
        </span>
      </h3>
      <div className="diary-days">
      {days.map((d) => (
        <div key={d} className="diary-day">
          <div className="diary-head" onClick={() => toggle(d)}>
            {isOpen(d) ? '▾' : '▸'} Day {d} · {DATES[d - 1]}
          </div>
          {isOpen(d) && (
          <ol>
            {entries
              .map((e, i) => ({ e, i }))
              .filter(({ e }) => e.day === d && !(e.kind === 'day' && e.text.startsWith('—')))
              .reverse()
              .map(({ e, i }) => (
                <li key={i} className={e.kind ?? ''}>
                  {e.text}
                </li>
              ))}
          </ol>
          )}
        </div>
      ))}
      </div>
    </div>
  );
}
