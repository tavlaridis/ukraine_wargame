import { useEffect, useLayoutEffect, useRef } from 'react';
import { GRAPH } from '../engine/graph';
import { DATES, LAST_DAY } from '../engine/rules';
import { makeUnit, REINFORCEMENTS, TD_BADGE, TD_STATS, TERRITORIAL_DEFENCE, type Reinforcement } from '../data/units';
import { nextTerritorialIndex } from '../engine/game';
import type { GameState } from '../engine/types';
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
 * Tomorrow's full reinforcement schedule, in a panel along the bottom of the map.
 * Every arrival is listed at once (the panel wraps onto more rows rather than scrolling),
 * including the Territorial Defence brigade expected to form at dawn.
 * Hovering an arrival point marks it on the map.
 */
export function ReinforcementTicker({ state, onHoverNode }: { state: GameState; onHoverNode: (node: string | null) => void }) {
  const { day } = state;
  // Clear the map marker when the day turns or the panel goes away.
  useEffect(() => () => onHoverNode(null), [day, onHoverNode]);

  // The panel grows upward onto more rows on busy days. Publish its height so the
  // floating side boxes stop above it instead of covering it.
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const host = document.documentElement;
    if (!el) return;
    const publish = () => host.style.setProperty('--ticker-h', `${el.offsetHeight}px`);
    publish();
    const obs = new ResizeObserver(publish);
    obs.observe(el);
    return () => {
      obs.disconnect();
      host.style.removeProperty('--ticker-h');
    };
  }, [day]);

  if (day >= LAST_DAY) return null;

  const arrivals = arrivalsTomorrow(day);
  const tdIndex = nextTerritorialIndex(state);
  const td = tdIndex === null ? null : TERRITORIAL_DEFENCE[tdIndex];
  const next = nextArrivalDay(day);
  const count = arrivals.length + (td ? 1 : 0);

  return (
    <div className="ticker" ref={ref} aria-label="Reinforcements arriving tomorrow">
      <div className="ticker-label">
        Tomorrow · {DATES[day]}
        <span>
          {count} {count === 1 ? 'formation' : 'formations'} arriving
        </span>
      </div>
      <div className="ticker-window">
        {arrivals.map((r, i) => (
          <TickerItem key={`${r.unit.name}-${i}`} r={r} onHoverNode={onHoverNode} />
        ))}
        {td && (
          <TickerItem
            r={{ day: day + 1, side: 'UA', node: td.node, axis: 'Mobilisation', unit: { name: td.name, short: td.short, badge: TD_BADGE, ...TD_STATS } }}
            onHoverNode={onHoverNode}
          />
        )}
        {arrivals.length === 0 && (
          <div className="ticker-empty">
            No scheduled formations{td ? ' besides Territorial Defence' : ''} tomorrow.
            {next ? ` Next on day ${next} (${DATES[next - 1]}).` : ''}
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
