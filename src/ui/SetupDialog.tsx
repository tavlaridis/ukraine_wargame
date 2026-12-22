import { useState } from 'react';
import type { Difficulty, GameOptions, Side } from '../engine/types';

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Easy: the computer plays loosely and gets one action a day fewer',
  normal: 'Normal: the balanced game',
  hard: 'Hard: the computer plays its best and gets one extra action a day',
};

/** Choose sides, difficulty and fog for a new game. On the first visit it also offers the tutorial. */
export function SetupDialog({
  welcome,
  initial,
  onStart,
  onTutorial,
  onCancel,
}: {
  welcome: boolean;
  initial: GameOptions;
  onStart: (o: GameOptions) => void;
  onTutorial: () => void;
  onCancel: () => void;
}) {
  const [cpu, setCpu] = useState<Side | null>(initial.cpu);
  const [difficulty, setDifficulty] = useState<Difficulty>(initial.difficulty ?? 'normal');
  const [fog, setFog] = useState(initial.fog);
  const [events, setEvents] = useState(initial.events !== false);
  return (
    <div className="overlay">
      <div className="welcome" role="dialog" aria-label="New game">
        <h2>{welcome ? 'Fourteen Days' : 'New game'}</h2>
        {welcome ? (
          <p>
            Ukraine, 24 February 2022. Russia has fourteen days to take Kyiv or the whole coast, and the Donbas. Ukraine wins by holding on.
            New to the game? The tutorial walks you through your first moves.
          </p>
        ) : (
          <p>This abandons the game in progress.</p>
        )}
        <div className="setup">
          <label>
            Players
            <select value={cpu ?? 'none'} onChange={(e) => setCpu(e.target.value === 'none' ? null : (e.target.value as Side))}>
              <option value="UA">You play Russia vs the computer</option>
              <option value="RU">You play Ukraine vs the computer</option>
              <option value="none">Two players, one screen</option>
            </select>
          </label>
          {cpu && (
            <label title={DIFFICULTY_LABEL[difficulty]}>
              Computer
              <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
                <option value="easy">Easy</option>
                <option value="normal">Normal</option>
                <option value="hard">Hard</option>
              </select>
            </label>
          )}
          {cpu && <div className="difficulty">{DIFFICULTY_LABEL[difficulty]}</div>}
          <label className="check">
            <input type="checkbox" checked={fog} onChange={(e) => setFog(e.target.checked)} /> Fog of war
          </label>
          <label className="check" title="Historical moments and the fortunes of war pop up at dawn and sway the battle.">
            <input type="checkbox" checked={events} onChange={(e) => setEvents(e.target.checked)} /> Historical and random events
          </label>
        </div>
        <div className="buttons">
          {welcome && <button onClick={onTutorial}>Play the tutorial</button>}
          <button className="primary" onClick={() => onStart({ fog, cpu, difficulty, events })}>
            {welcome ? 'Start a game' : 'Start'}
          </button>
          <button onClick={onCancel}>{welcome ? 'Close' : 'Cancel'}</button>
        </div>
      </div>
    </div>
  );
}
