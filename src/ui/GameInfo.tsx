import { edgeLabel, fmtInit, type MovePlan } from '../engine/game';
import { GRAPH } from '../engine/graph';
import { CRT, PURSUIT_HIT_ROLL, WEATHER_INFO } from '../engine/rules';
import type { GameState } from '../engine/types';
import { SIDE_COLOURS } from './Counter';

// Small read-only displays used around the map: objectives, initiative, odds and move costs.

export function Objective({ label, held, total, required }: { label: string; held: number; total: number; required?: boolean }) {
  const done = held === total;
  return (
    <div className={`objective ${done ? 'done' : ''}`}>
      <span>
        {required ? '■ ' : '□ '}
        {label}
      </span>
      <span>
        {held}/{total}
      </span>
    </div>
  );
}

export function InitiativeTrack({ value }: { value: number }) {
  const cells = [-3, -2, -1, 0, 1, 2, 3];
  return (
    <div className="init">
      <div className="init-label">Initiative: {fmtInit(value)}</div>
      <div className="init-track">
        {cells.map((c) => (
          <div
            key={c}
            className={`cell ${c === value ? 'on' : ''}`}
            style={c === value ? { background: c > 0 ? SIDE_COLOURS.RU.fill : c < 0 ? SIDE_COLOURS.UA.fill : '#666' } : undefined}
          >
            {c === 0 ? '0' : Math.abs(c)}
          </div>
        ))}
      </div>
      <div className="init-ends">
        <span>Ukraine</span>
        <span>Russia</span>
      </div>
    </div>
  );
}

/** The six possible results of an attack at this odds column, one per die roll. */
export function OutcomeRow({ column }: { column: number }) {
  return (
    <table className="outcomes">
      <tbody>
        <tr>
          {CRT[column].map((_, i) => (
            <th key={i}>{i + 1}</th>
          ))}
        </tr>
        <tr>
          {CRT[column].map(([a, d, r], i) => (
            <td key={i} title={`Attacker loses ${a}, defender loses ${d}${r ? ', defender retreats' : ''}`}>
              {a}/{d}
              {r ? 'R' : ''}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

/** Route, road-by-road costs and warnings for moving to a hovered location. */
export function MovePlanTip({ plan, pursuitDice, weather }: { plan: MovePlan; pursuitDice: number; weather: GameState['weather'] }) {
  return (
    <div className="move-plan">
      <div className="total">
        Move here: {plan.cost} of {plan.mp} MP
      </div>
      {plan.dugInPenalty && <div className="move-stop">Leaving the trenches: −{plan.dugInPenalty} MP</div>}
      {plan.legs.map((leg) => (
        <div key={leg.to} className="move-leg">
          <span>
            {edgeLabel(leg.type)} to {GRAPH.node(leg.to).name}
            {leg.notes.length > 0 && <span className="why"> ({leg.notes.join(', ')})</span>}
          </span>
          <b>{leg.cost}</b>
        </div>
      ))}
      {(weather === 'rain' || weather === 'mud') && (
        <div className="move-stop">
          {WEATHER_INFO[weather].label}: {WEATHER_INFO[weather].note.replace(/ ?Off-highway attacks.*$|; off-highway attacks.*$/, '.').replace(/\.\.$/, '.')}
        </div>
      )}
      {plan.stop && <div className="move-stop">{plan.stop}</div>}
      {pursuitDice > 0 && (
        <div className="move-warn">
          Leaving contact: {pursuitDice} free {pursuitDice === 1 ? 'shot' : 'shots'} at {PURSUIT_HIT_ROLL}+
        </div>
      )}
    </div>
  );
}
