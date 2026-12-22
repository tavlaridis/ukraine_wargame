import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { GRAPH } from '../engine/graph';
import { DATES, LAST_DAY } from '../engine/rules';
import { makeUnit, REINFORCEMENTS } from '../data/units';
import { expectedArrivals, type ExpectedArrival } from '../engine/game';
import type { GameState } from '../engine/types';
import { BadgeIcon, SIDE_COLOURS, TypeSymbol } from './Counter';

/** The first day after `day` with a scheduled arrival, if any. */
function nextArrivalDay(day: number): number | null {
  const later = REINFORCEMENTS.filter((r) => r.day > day && r.day <= LAST_DAY).map((r) => r.day);
  return later.length ? Math.min(...later) : null;
}

/**
 * Tomorrow's full reinforcement schedule, in a panel along the bottom of the map.
 * Every arrival is listed at once, grouped by arrival point in one tidy row of tiles,
 * including the Territorial Defence brigade expected to form at dawn. A formation whose
 * planned place is full or lost is listed where it would enter instead.
 * Hovering a place name marks it on the map.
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

  const all = useMemo(() => expectedArrivals(state), [state]);
  if (day >= LAST_DAY) return null;

  const scheduled = all.some((a) => !a.territorial);
  const groups = groupByPlace(all);
  const next = nextArrivalDay(day);

  return (
    <div className="ticker" ref={ref} aria-label="Reinforcements arriving tomorrow">
      <div className="ticker-label">
        Tomorrow · {DATES[day]}
        <span>
          {all.length} {all.length === 1 ? 'formation' : 'formations'} arriving
        </span>
      </div>
      <div className="ticker-window">
        {groups.map((g) => (
          <ArrivalGroup key={`${g.side}-${g.node}`} group={g} onHoverNode={onHoverNode} />
        ))}
        {!scheduled && (
          <div className="ticker-empty">
            No scheduled formations{all.length ? ' besides Territorial Defence' : ''} tomorrow.
            {next ? ` Next on day ${next} (${DATES[next - 1]}).` : ''}
          </div>
        )}
      </div>
    </div>
  );
}

interface PlaceGroup {
  side: ExpectedArrival['side'];
  node: string;
  units: ExpectedArrival[];
}

/** One group per arrival point: Russia first, then the busiest places, then by name. */
function groupByPlace(list: ExpectedArrival[]): PlaceGroup[] {
  const map = new Map<string, PlaceGroup>();
  for (const r of list) {
    const key = `${r.side}-${r.node}`;
    if (!map.has(key)) map.set(key, { side: r.side, node: r.node, units: [] });
    map.get(key)!.units.push(r);
  }
  return [...map.values()].sort(
    (a, b) =>
      (a.side === b.side ? 0 : a.side === 'RU' ? -1 : 1) ||
      b.units.length - a.units.length ||
      GRAPH.node(a.node).name.localeCompare(GRAPH.node(b.node).name),
  );
}

function ArrivalGroup({ group, onHoverNode }: { group: PlaceGroup; onHoverNode: (node: string | null) => void }) {
  const where = GRAPH.node(group.node).name;
  return (
    <div className={`ticker-group side-${group.side}`}>
      <div
        className="ticker-place"
        onMouseEnter={() => onHoverNode(group.node)}
        onMouseLeave={() => onHoverNode(null)}
        title={`Show ${where} on the map`}
      >
        {where}
      </div>
      <div className="ticker-units">
        {group.units.map((r, i) => (
          <TickerItem key={`${r.unit.name}-${i}`} r={r} />
        ))}
      </div>
    </div>
  );
}

function TickerItem({ r }: { r: ExpectedArrival }) {
  const unit = makeUnit('ticker', r);
  const c = SIDE_COLOURS[r.side];
  return (
    <div className="ticker-item" title={r.missing ? `${r.unit.name}: arrives ${r.missing} step short, Western support is low` : r.unit.name}>
      <svg width={40} height={20} className="ticker-counter">
        <rect width={40} height={20} rx={3} fill={c.fill} />
        {unit.badge && <BadgeIcon badge={unit.badge} x={2} y={2} s={16} />}
        <TypeSymbol unit={unit} x={20} y={4} w={17} h={12} stroke={c.text} />
      </svg>
      <span className="ticker-name">{r.unit.short}</span>
      {!!r.missing && <span className="ticker-short">−{r.missing} step</span>}
    </div>
  );
}
