import { useEffect } from 'react';
import { sideName } from '../engine/game';
import type { GameState } from '../engine/types';
import { SIDE_COLOURS } from './Counter';
import { play } from './sound';
import { turnDetail, type TurnCue } from './turnCue';

/** How long the turn banner stays up; matches the turn-sweep animation in theme.css. */
const SWEEP_MS = 1900;

/** Two players on one screen: whose turn it is, always on show along the top edge of the frame. */
export function TurnPlate({ state }: { state: GameState }) {
  const c = SIDE_COLOURS[state.active];
  return (
    <div className="turn-plate" style={{ color: c.text }}>
      <b>{sideName(state.active)}'s turn</b>
      <span>{turnDetail(state)}</span>
    </div>
  );
}

/** A band across the map each time the turn changes hands. It never blocks clicks. */
export function TurnSweep({ cue, onDone }: { cue: TurnCue; onDone: () => void }) {
  useEffect(() => {
    play(cue.side === 'RU' ? 'turnRU' : 'turnUA');
    const t = setTimeout(onDone, SWEEP_MS);
    return () => clearTimeout(t);
    // Each cue is mounted afresh (keyed), so this runs once per announcement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const c = SIDE_COLOURS[cue.side];
  return (
    <div className={`turn-sweep ${cue.side}`} role="status" style={{ background: c.fill, color: c.text }}>
      <b>{cue.title}</b>
      <span>{cue.detail}</span>
    </div>
  );
}
