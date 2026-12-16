import type { Unit } from '../engine/types';

export const COUNTER_W = 44;
export const COUNTER_H = 30;

export const SIDE_COLOURS = {
  RU: { fill: '#9e3b2f', edge: '#5c1d16', text: '#fbeee6' },
  UA: { fill: '#2f5d9e', edge: '#173563', text: '#ffe066' },
};

/** NATO-style unit-type symbol drawn inside a small frame. */
export function TypeSymbol({ unit, x, y, w, h, stroke }: { unit: Unit; x: number; y: number; w: number; h: number; stroke: string }) {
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

export function Counter({ unit, x, y, selected, faded }: { unit: Unit; x: number; y: number; selected?: boolean; faded?: boolean }) {
  const c = SIDE_COLOURS[unit.side];
  return (
    <g transform={`translate(${x},${y})`} opacity={faded ? 0.55 : 1}>
      <rect
        width={COUNTER_W}
        height={COUNTER_H}
        rx={3}
        fill={c.fill}
        stroke={selected ? '#fff' : c.edge}
        strokeWidth={selected ? 2.5 : 1.2}
      />
      <TypeSymbol unit={unit} x={4} y={4} w={16} h={11} stroke={c.text} />
      {/* strength pips */}
      {Array.from({ length: unit.maxSteps }, (_, i) => (
        <rect key={i} x={24 + i * 4.5} y={5} width={3.2} height={9} fill={i < unit.steps ? c.text : 'none'} stroke={c.text} strokeWidth={0.6} />
      ))}
      <text x={COUNTER_W / 2} y={25} fontSize={7.5} textAnchor="middle" fill={c.text} fontWeight={700}>
        {unit.short}
      </text>
      {unit.tired && (
        <text x={COUNTER_W - 2} y={COUNTER_H - 1} fontSize={6} textAnchor="end" fill="#fff">
          T
        </text>
      )}
      {unit.dugIn && <rect x={1} y={COUNTER_H - 3} width={COUNTER_W - 2} height={2} fill="#c9a227" />}
    </g>
  );
}
