import { GRAPH } from '../engine/graph';
import { DATES, LAST_DAY } from '../engine/rules';
import { makeUnit, REINFORCEMENTS, type Reinforcement } from '../data/units';
import { BadgeIcon, SIDE_COLOURS, TypeSymbol } from './Counter';

/** Scheduled reinforcements still to come, in arrival order. */
export function upcomingReinforcements(day: number): Reinforcement[] {
  return REINFORCEMENTS.filter((r) => r.day > day && r.day <= LAST_DAY).sort((a, b) => a.day - b.day);
}

/**
 * The reinforcement queue as a news-style ticker along the bottom of the map.
 * It scrolls continuously (pausing under the mouse) and highlights tomorrow's arrivals.
 */
export function ReinforcementTicker({ day }: { day: number }) {
  const queue = upcomingReinforcements(day);
  if (day >= LAST_DAY) return null;

  const items = queue.map((r, i) => <TickerItem key={`${r.unit.name}-${i}`} r={r} tomorrow={r.day === day + 1} />);
  // Seconds for one full loop: slow enough to read each entry.
  const duration = Math.max(20, queue.length * 4);

  return (
    <div className="ticker" aria-label="Reinforcement queue">
      <div className="ticker-label">
        Reinforcements
        <span>+1 TD brigade each dawn</span>
      </div>
      <div className="ticker-window">
        {queue.length === 0 ? (
          <div className="ticker-empty">No more scheduled formations. Territorial Defence keeps forming each dawn.</div>
        ) : (
          <div className="ticker-track" style={{ animationDuration: `${duration}s` }}>
            <div className="ticker-run">{items}</div>
            {/* A second copy makes the loop seamless; screen readers skip it. */}
            <div className="ticker-run" aria-hidden="true">
              {items}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TickerItem({ r, tomorrow }: { r: Reinforcement; tomorrow: boolean }) {
  const unit = makeUnit('ticker', r);
  const c = SIDE_COLOURS[r.side];
  const where = GRAPH.node(r.node).name;
  return (
    <div
      className={`ticker-item ${tomorrow ? 'tomorrow' : ''}`}
      title={`${r.unit.name}: arrives day ${r.day} (${DATES[r.day - 1]}) at ${where}`}
    >
      <span className="ticker-day">{tomorrow ? 'Tomorrow' : `Day ${r.day}`}</span>
      <svg width={40} height={20} className="ticker-counter">
        <rect width={40} height={20} rx={3} fill={c.fill} />
        {unit.badge && <BadgeIcon badge={unit.badge} x={2} y={2} s={16} />}
        <TypeSymbol unit={unit} x={20} y={4} w={17} h={12} stroke={c.text} />
      </svg>
      <span className="ticker-name" style={{ color: c.fill }}>
        {r.unit.short}
      </span>
      <span className="ticker-where">at {where}</span>
    </div>
  );
}
