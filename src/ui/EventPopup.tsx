import { eventDef } from '../engine/events';
import { sideName } from '../engine/game';
import { DATES } from '../engine/rules';
import type { FiredEvent, GameState, Side } from '../engine/types';
import { SIDE_COLOURS } from './Counter';

/**
 * One event, as a dispatch card: what happened and what it does. A decision
 * shows its options to the side that must answer; once answered (by a player
 * or the computer) it shows the choice and its results.
 */
export function EventPopup({
  event,
  canDecide,
  waiting,
  onDecide,
  onClose,
  remaining,
  viewer,
}: {
  event: FiredEvent;
  /** Whose eyes the popup is read through under fog of war (null: everything shown). */
  viewer: Side | null;
  /** This screen's player answers the decision now. */
  canDecide: boolean;
  /** The computer is still deciding. */
  waiting: boolean;
  onDecide: (option: number) => void;
  onClose: () => void;
  /** More events waiting after this one. */
  remaining: number;
}) {
  const def = eventDef(event.id);
  const open = !!def.decision && event.choice === undefined;
  const tone: Side | null = def.favours;
  const accent = tone ? SIDE_COLOURS[tone].fill : '#5b4a2c';
  const chosen = def.decision && event.choice !== undefined ? def.decision.options[event.choice] : null;
  return (
    <div className="overlay event-overlay">
      <div className="event-card" role="dialog" aria-label={def.title} style={{ borderTopColor: accent }}>
        <div className="event-kicker">
          <span className={`event-kind ${def.kind}`}>{def.kind === 'historical' ? 'Historical event' : 'Fortunes of war'}</span>
          <span>
            Day {event.day} · {DATES[event.day - 1]}
            {def.date && def.kind === 'historical' && !def.date.startsWith(DATES[event.day - 1]) ? ` (historically ${def.date})` : ''}
          </span>
        </div>
        <h2>{def.title}</h2>
        <p className="event-text">{def.text}</p>
        {tone && !def.decision && (
          <div className="event-favours" style={{ color: accent }}>
            Good news for {sideName(tone)}
          </div>
        )}

        {open && def.decision && (
          <div className="event-decision">
            <div className="event-prompt">
              <b>{sideName(def.decision.side)} decides:</b> {def.decision.prompt}
            </div>
            {def.decision.options.map((o, i) => (
              <button key={o.label} className="event-option" disabled={!canDecide} onClick={() => onDecide(i)}>
                <b>{o.label}</b>
                <span>{o.summary}</span>
              </button>
            ))}
            {!canDecide && (
              <p className="small">
                {waiting ? `${sideName(def.decision.side)} (computer) is deciding…` : `Waiting for ${sideName(def.decision.side)} to decide.`}
              </p>
            )}
          </div>
        )}

        {chosen && (
          <div className="event-prompt">
            <b>{sideName(def.decision!.side)} chose:</b> {chosen.label}
          </div>
        )}
        {!open && event.results.length > 0 && (
          <ul className="event-results">
            {event.results.map((r, i) => (
              <li key={i}>{viewer && event.masked?.[i]?.from === viewer ? event.masked[i].text : r}</li>
            ))}
          </ul>
        )}
        {!open && (
          <div className="buttons">
            <button className="primary" autoFocus onClick={onClose}>
              {remaining > 0 ? `Next event (${remaining} more)` : 'Continue'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Lasting event effects in force today, for the weather box. */
export function ActiveEffects({ state }: { state: GameState }) {
  const mods = (state.modifiers ?? []).filter((m) => m.untilDay >= state.day);
  if (!mods.length) return null;
  return (
    <section className="active-effects">
      <h3>Event effects</h3>
      <ul>
        {mods.map((m, i) => (
          <li key={i}>
            {m.label}
            <span className="small"> · {m.untilDay >= 14 ? 'rest of the war' : m.untilDay === state.day ? 'today' : `to ${DATES[m.untilDay - 1]}`}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
