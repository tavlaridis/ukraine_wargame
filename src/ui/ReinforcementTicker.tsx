import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GRAPH } from '../engine/graph';
import { DATES, LAST_DAY } from '../engine/rules';
import { makeUnit, REINFORCEMENTS, type Reinforcement } from '../data/units';
import { BadgeIcon, SIDE_COLOURS, TypeSymbol } from './Counter';

/** Scheduled formations arriving at the next dawn. */
export function arrivalsTomorrow(day: number): Reinforcement[] {
  if (day >= LAST_DAY) return [];
  return REINFORCEMENTS.filter((r) => r.day === day + 1);
}

/** The first day after `day` with a scheduled arrival, if any. */
function nextArrivalDay(day: number): number | null {
  const later = REINFORCEMENTS.filter((r) => r.day > day && r.day <= LAST_DAY).map((r) => r.day);
  return later.length ? Math.min(...later) : null;
}

/**
 * Tomorrow's reinforcement schedule, as a ticker along the bottom of the map.
 * It sits still when everything fits and scrolls (pausing under the mouse) when it doesn't.
 * Hovering an arrival point marks it on the map.
 */
export function ReinforcementTicker({ day, onHoverNode }: { day: number; onHoverNode: (node: string | null) => void }) {
  const arrivals = arrivalsTomorrow(day);
  const windowRef = useRef<HTMLDivElement>(null);
  const runRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);

  // Clear the map marker when the day turns or the ticker goes away.
  useEffect(() => () => onHoverNode(null), [day, onHoverNode]);

  useLayoutEffect(() => {
    const measure = () => {
      const w = windowRef.current;
      const r = runRef.current;
      setOverflow(!!w && !!r && r.scrollWidth > w.clientWidth);
    };
    measure();
    const obs = new ResizeObserver(measure);
    if (windowRef.current) obs.observe(windowRef.current);
    return () => obs.disconnect();
  }, [day]);

  if (day >= LAST_DAY) return null;

  const items = (copy: number) =>
    arrivals.map((r, i) => <TickerItem key={`${copy}-${r.unit.name}-${i}`} r={r} onHoverNode={onHoverNode} />);
  const next = nextArrivalDay(day);

  return (
    <div className="ticker" aria-label="Reinforcements arriving tomorrow">
      <div className="ticker-label">
        Tomorrow · {DATES[day]}
        <span>+1 TD brigade each dawn</span>
      </div>
      <div className="ticker-window" ref={windowRef}>
        {arrivals.length === 0 ? (
          <div className="ticker-empty">
            No scheduled formations tomorrow.
            {next ? ` Next arrivals on day ${next} (${DATES[next - 1]}).` : ''}
          </div>
        ) : (
          <div
            className={`ticker-track ${overflow ? 'scrolling' : ''}`}
            style={overflow ? { animationDuration: `${Math.max(16, arrivals.length * 5)}s` } : undefined}
          >
            <div className="ticker-run" ref={runRef}>
              {items(0)}
            </div>
            {/* A second copy makes the scroll loop seamless; screen readers skip it. */}
            {overflow && (
              <div className="ticker-run" aria-hidden="true">
                {items(1)}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function TickerItem({ r, onHoverNode }: { r: Reinforcement; onHoverNode: (node: string | null) => void }) {
  const unit = makeUnit('ticker', r);
  const c = SIDE_COLOURS[r.side];
  const where = GRAPH.node(r.node).name;
  return (
    <div className="ticker-item" title={r.unit.name}>
      <svg width={40} height={20} className="ticker-counter">
        <rect width={40} height={20} rx={3} fill={c.fill} />
        {unit.badge && <BadgeIcon badge={unit.badge} x={2} y={2} s={16} />}
        <TypeSymbol unit={unit} x={20} y={4} w={17} h={12} stroke={c.text} />
      </svg>
      <span className="ticker-name" style={{ color: c.fill }}>
        {r.unit.short}
      </span>
      <span className="ticker-where">
        at{' '}
        <span
          className="ticker-place"
          onMouseEnter={() => onHoverNode(r.node)}
          onMouseLeave={() => onHoverNode(null)}
          title={`Show ${where} on the map`}
        >
          {where}
        </span>
      </span>
    </div>
  );
}
