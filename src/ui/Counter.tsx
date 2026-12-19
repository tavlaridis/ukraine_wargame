import { memo } from 'react';
import type { Badge, Side, Unit } from '../engine/types';

export const COUNTER_W = 54;
/** Height of the card itself. */
export const COUNTER_H = 34;
/** The hit-point bar hangs this far below the card. */
export const HP_BAR_H = 6;

/** Hit-point colours, the same as the HP meter in the tooltip and unit panel. */
export function hpColour(steps: number, max: number): string {
  const f = steps / max;
  return f > 0.6 ? '#2e7d32' : f > 0.3 ? '#ef6c00' : '#c62828';
}

export const SIDE_COLOURS = {
  RU: { fill: '#9e3b2f', edge: '#5c1d16', text: '#fbeee6' },
  UA: { fill: '#2f5d9e', edge: '#173563', text: '#ffe066' },
};

/** NATO-style unit-type symbol drawn inside a small frame. */
export function TypeSymbol({
  unit,
  x,
  y,
  w,
  h,
  stroke,
}: {
  unit: Unit;
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string;
}) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const cross = (
    <>
      <line x1={x} y1={y} x2={x + w} y2={y + h} stroke={stroke} strokeWidth={1} />
      <line x1={x} y1={y + h} x2={x + w} y2={y} stroke={stroke} strokeWidth={1} />
    </>
  );
  const tracks = <rect x={x + w * 0.2} y={y + h * 0.28} width={w * 0.6} height={h * 0.44} rx={h * 0.22} fill="none" stroke={stroke} strokeWidth={1} />;
  let inner: React.ReactNode = null;
  switch (unit.type) {
    case 'armour':
      inner = tracks;
      break;
    case 'mech':
      inner = (
        <>
          {cross}
          {tracks}
        </>
      );
      break;
    case 'motor':
      inner = (
        <>
          {cross}
          <circle cx={cx - 3} cy={y + h - 2} r={1.2} fill={stroke} />
          <circle cx={cx + 3} cy={y + h - 2} r={1.2} fill={stroke} />
        </>
      );
      break;
    case 'airborne':
      inner = (
        <>
          {cross}
          <path d={`M ${cx - 5} ${y + h - 1} q 2.5 -4 5 0 q 2.5 -4 5 0`} fill="none" stroke={stroke} strokeWidth={1} />
        </>
      );
      break;
    case 'marines':
      inner = (
        <>
          {cross}
          <path d={`M ${cx} ${y + 2} v ${h - 4} M ${cx - 3} ${y + h - 4} q 3 3 6 0`} fill="none" stroke={stroke} strokeWidth={1} />
        </>
      );
      break;
    case 'guard':
      inner = (
        <>
          {cross}
          <text x={cx} y={cy + 2} fontSize={5} textAnchor="middle" fill={stroke} fontWeight={700}>
            NG
          </text>
        </>
      );
      break;
    case 'territorial':
      inner = (
        <text x={cx} y={cy + 2.5} fontSize={6} textAnchor="middle" fill={stroke} fontWeight={700}>
          TD
        </text>
      );
      break;
  }
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="none" stroke={stroke} strokeWidth={1} />
      {inner}
    </g>
  );
}

function starPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.48 : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(2)},${(cy + rr * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

/** A formation's insignia: a coloured shape with a short mark, drawn in an s × s box. */
export function BadgeIcon({ badge, x, y, s }: { badge: Badge; x: number; y: number; s: number }) {
  const cx = x + s / 2;
  const cy = y + s / 2;
  const sw = Math.max(0.6, s / 14);
  const common = { fill: badge.bg, stroke: badge.fg, strokeWidth: sw };
  let shape: React.ReactNode;
  let textY = cy + s * 0.13;
  switch (badge.shape) {
    case 'circle':
      shape = <circle cx={cx} cy={cy} r={s / 2 - sw / 2} {...common} />;
      break;
    case 'shield':
      shape = (
        <path
          d={`M ${x + sw} ${y + sw} H ${x + s - sw} V ${y + s * 0.55} Q ${x + s - sw} ${y + s * 0.88} ${cx} ${y + s - sw} Q ${x + sw} ${y + s * 0.88} ${x + sw} ${y + s * 0.55} Z`}
          {...common}
        />
      );
      textY = cy + s * 0.05;
      break;
    case 'diamond':
      shape = <polygon points={`${cx},${y} ${x + s},${cy} ${cx},${y + s} ${x},${cy}`} {...common} />;
      break;
    case 'star':
      shape = <polygon points={starPoints(cx, cy + s * 0.04, s / 2)} {...common} />;
      textY = cy + s * 0.16;
      break;
    case 'triangle':
      shape = <polygon points={`${cx},${y + sw} ${x + s - sw},${y + s - sw} ${x + sw},${y + s - sw}`} {...common} />;
      textY = cy + s * 0.27;
      break;
    case 'square':
      shape = <rect x={x + sw / 2} y={y + sw / 2} width={s - sw} height={s - sw} {...common} />;
      break;
    case 'hex': {
      const r = s / 2 - sw / 2;
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i;
        return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
      }).join(' ');
      shape = <polygon points={pts} {...common} />;
      break;
    }
    case 'chevron':
      shape = (
        <polygon
          points={`${x},${y + s * 0.25} ${cx},${y} ${x + s},${y + s * 0.25} ${x + s},${y + s} ${cx},${y + s * 0.75} ${x},${y + s}`}
          {...common}
        />
      );
      break;
    case 'cross': {
      const a = s * 0.3;
      shape = (
        <path
          d={`M ${x + a} ${y} H ${x + s - a} V ${y + a} H ${x + s} V ${y + s - a} H ${x + s - a} V ${y + s} H ${x + a} V ${y + s - a} H ${x} V ${y + a} H ${x + a} Z`}
          {...common}
        />
      );
      break;
    }
    case 'wing':
      // A parachute canopy over a small harness: airborne and air assault formations.
      shape = (
        <>
          <path d={`M ${x + sw} ${cy + s * 0.12} A ${s / 2 - sw} ${s * 0.48} 0 0 1 ${x + s - sw} ${cy + s * 0.12} Z`} {...common} />
          <path
            d={`M ${x + sw} ${cy + s * 0.12} L ${cx} ${y + s - sw} L ${x + s - sw} ${cy + s * 0.12}`}
            fill="none"
            stroke={badge.bg}
            strokeWidth={sw * 1.4}
          />
        </>
      );
      textY = cy + s * 0.02;
      break;
  }
  const mark = badge.mark ?? '';
  const fontSize = s * (mark.length <= 1 ? 0.55 : mark.length === 2 ? 0.46 : 0.36);
  return (
    <g>
      {shape}
      {mark && (
        <text x={cx} y={textY} fontSize={fontSize} textAnchor="middle" fill={badge.fg} fontWeight={800} fontFamily="system-ui, sans-serif">
          {mark}
        </text>
      )}
    </g>
  );
}

/** Current attack and defence: both scale with remaining steps, and a tired unit attacks at half. */
export function currentStats(unit: Unit) {
  const f = unit.steps / unit.maxSteps;
  return {
    attack: Math.round(unit.attack * f * (unit.tired ? 0.5 : 1)),
    defence: Math.round(unit.defence * f),
    mp: unit.mp,
  };
}

/** The NATO symbol is drawn at its usual 17 × 11 and scaled up to fill the card. */
const SYMBOL_SCALE = 1.75;
/** Where the NATO symbol starts: clear of the left column, then as near the card's centre as fits. */
const SYMBOL_X = 15;

/** Memoised: a unit only changes when an action is played, not on hover. */
export const Counter = memo(function Counter({
  unit,
  x,
  y,
  selected,
  faded,
  animate,
  onMap,
}: {
  unit: Unit;
  /** Top-left corner, or with `onMap` the location's centre. */
  x: number;
  y: number;
  /**
   * On the board: the card's top-left as an offset from (x, y), in card units.
   * The card is then scaled about (x, y) with the zoom (.zoom-scaled).
   */
  onMap?: { dx: number; dy: number };
  selected?: boolean;
  faded?: boolean;
  /** Slide to a new position instead of jumping (CSS transition on the board). */
  animate?: boolean;
}) {
  const c = SIDE_COLOURS[unit.side];
  const place = animate
    ? { style: { transform: `translate(${x}px, ${y}px)` }, className: 'counter moving' }
    : { transform: `translate(${x},${y})` };
  const cur = currentStats(unit);
  const pipGap = 1;
  const pipW = (COUNTER_W - 2 - pipGap * (unit.maxSteps - 1)) / unit.maxSteps;
  const hp = hpColour(unit.steps, unit.maxSteps);
  return (
    <g {...place} opacity={faded ? 0.55 : 1} data-unit={unit.id}>
      <OnMap at={onMap}>
        {/* hit points: a bar hanging off the bottom of the card, one segment per step, coloured by how much is left */}
        <path
          d={`M 0 ${COUNTER_H - 3} H ${COUNTER_W} V ${COUNTER_H + HP_BAR_H - 2} Q ${COUNTER_W} ${COUNTER_H + HP_BAR_H} ${COUNTER_W - 2} ${COUNTER_H + HP_BAR_H} H 2 Q 0 ${COUNTER_H + HP_BAR_H} 0 ${COUNTER_H + HP_BAR_H - 2} Z`}
          fill="#1d1d1b"
        />
        {Array.from({ length: unit.maxSteps }, (_, i) => (
          <rect
            key={`s${i}`}
            x={1 + i * (pipW + pipGap)}
            y={COUNTER_H + 0.8}
            width={pipW}
            height={HP_BAR_H - 1.8}
            rx={0.8}
            fill={i < unit.steps ? hp : '#4a4a46'}
          />
        ))}
        <rect
          width={COUNTER_W}
          height={COUNTER_H}
          rx={3}
          fill={c.fill}
          stroke={selected ? '#fff' : c.edge}
          strokeWidth={selected ? 2.5 : 1.2}
        />
        {/* left column: insignia, then attack over defence; the unit type sits just right of the column, near the card's centre.
            Name, movement and status are in the hover tooltip. */}
        {unit.badge && <BadgeIcon badge={unit.badge} x={2} y={2.5} s={10} />}
        {[cur.attack, cur.defence].map((v, i) => (
          <text
            key={i}
            x={7}
            y={22 + i * 9}
            fontSize={9}
            textAnchor="middle"
            fontWeight={800}
            fill={c.text}
            fontFamily="system-ui, sans-serif"
          >
            {v}
          </text>
        ))}
        <g
          transform={`translate(${SYMBOL_X},${(COUNTER_H - 11 * SYMBOL_SCALE) / 2}) scale(${SYMBOL_SCALE})`}
        >
          <TypeSymbol unit={unit} x={0} y={0} w={17} h={11} stroke={c.text} />
        </g>
      </OnMap>
    </g>
  );
});

/** Scales its contents about the current origin with the zoom, after shifting them by `at`. */
function OnMap({ at, children }: { at?: { dx: number; dy: number }; children: React.ReactNode }) {
  if (!at) return <>{children}</>;
  return (
    <g className="zoom-scaled">
      <g transform={`translate(${at.dx},${at.dy})`}>{children}</g>
    </g>
  );
}

/** Fog of war: an enemy stack the viewer knows is there but cannot identify. */
export function UnknownCounter({ side, x, y }: { side: Side; x: number; y: number }) {
  const c = SIDE_COLOURS[side];
  return (
    <g transform={`translate(${x},${y})`}>
      <OnMap at={{ dx: -COUNTER_W / 2, dy: -COUNTER_H / 2 }}>
        <rect width={COUNTER_W} height={COUNTER_H} rx={3} fill={c.fill} stroke={c.edge} strokeWidth={1.2} opacity={0.8} />
        <text x={COUNTER_W / 2} y={23} fontSize={20} textAnchor="middle" fill={c.text} fontWeight={800}>
          ?
        </text>
      </OnMap>
    </g>
  );
}
