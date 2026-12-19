import { useLayoutEffect, useRef, useState } from 'react';
import { DAWN_HOUR, DUSK_HOUR, timeOfDay } from '../engine/game';
import type { GameState } from '../engine/types';

/**
 * Time-of-day bar, joined to the right of the day/date box in the top-left corner.
 * A strip of hours slides right to left under a fixed pointer in the middle; the
 * hour at the pointer is the current time. Time is driven by the game, not the real
 * clock: dawn (06:00) at the start of each day, dusk (18:00) when the last action is
 * spent, and each action spent by either side moves the strip on by an equal share.
 */

const PX = 22; // pixels per hour
const W = 13 * PX; // visible width: about six hours either side of the pointer
const H = 28;
const BAND_TOP = 3;
const BAND_H = 22;

export function phaseName(hour: number): string {
  if (hour < 7) return 'Dawn';
  if (hour < 11) return 'Morning';
  if (hour < 13) return 'Midday';
  if (hour < 17) return 'Afternoon';
  if (hour < 19) return 'Dusk';
  return 'Night';
}

function clock(hour: number): string {
  const mins = Math.round((hour * 60) / 5) * 5; // to the nearest five minutes
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** One day of the strip (00:00 to 24:00), drawn from x = 0. */
function DayStrip({ actionTicks }: { actionTicks: number[] }) {
  const x = (h: number) => h * PX;
  const seg = (from: number, to: number, fill: string) => <rect x={x(from)} y={BAND_TOP} width={x(to) - x(from)} height={BAND_H} fill={fill} />;
  const y2 = BAND_TOP + BAND_H;
  return (
    <>
      {seg(0, DAWN_HOUR - 1, '#1b2440')}
      {seg(DAWN_HOUR - 1, DAWN_HOUR + 1, '#e7925a')}
      {seg(DAWN_HOUR + 1, DUSK_HOUR - 1, '#8cc3e8')}
      {seg(DUSK_HOUR - 1, DUSK_HOUR + 1, '#c8643f')}
      {seg(DUSK_HOUR + 1, 24, '#1b2440')}
      {/* Stars at night */}
      {[0.6, 1.9, 3.3, 4.4, 19.8, 21.1, 22.4, 23.5].map((t, i) => (
        <circle key={t} cx={x(t)} cy={BAND_TOP + 5 + (i % 3) * 6} r={i % 2 ? 0.8 : 1.2} fill="#e8ecff" opacity={0.85} />
      ))}
      {/* Moon at midnight, sun at noon */}
      <g transform={`translate(${x(0.5)},${BAND_TOP + BAND_H / 2})`}>
        <path d="M2,-6 A6.5,6.5 0 1 0 2,6 A5,5 0 1 1 2,-6 Z" fill="#f3efd8" />
      </g>
      <g transform={`translate(${x(12)},${BAND_TOP + BAND_H / 2})`}>
        {Array.from({ length: 8 }, (_, i) => (
          <line key={i} x1={0} y1={6.5} x2={0} y2={9} stroke="#f6b81a" strokeWidth={1.5} strokeLinecap="round" transform={`rotate(${i * 45})`} />
        ))}
        <circle r={5} fill="#ffd54a" stroke="#f6b81a" />
      </g>
      {/* Hour and quarter-hour ticks along the bottom edge */}
      {Array.from({ length: 96 }, (_, q) => {
        const t = q / 4;
        const hourTick = q % 4 === 0;
        const day = t >= DAWN_HOUR && t <= DUSK_HOUR;
        return <line key={q} x1={x(t)} y1={y2} x2={x(t)} y2={y2 - (hourTick ? 5 : 2.5)} stroke={day ? '#2b2a26' : '#c9cfe6'} strokeWidth={hourTick ? 1.2 : 0.6} />;
      })}
      {/* Hour numbers (sun and moon stand in for 12 and 00) */}
      {Array.from({ length: 24 }, (_, i) => i)
        .filter((i) => i !== 0 && i !== 12)
        .map((i) => (
          <text key={i} x={x(i)} y={BAND_TOP + BAND_H / 2 - 1} className="tb-hour" fill={i > DAWN_HOUR && i < DUSK_HOUR ? '#2b2a26' : '#f4efe3'}>
            {String(i).padStart(2, '0')}
          </text>
        ))}
      {/* One notch per action of today: the strip moves one notch per action spent */}
      {actionTicks.map((t) => (
        <line key={t} x1={x(t)} y1={BAND_TOP} x2={x(t)} y2={BAND_TOP + 5} stroke="#2b2a26" strokeWidth={1.8} />
      ))}
    </>
  );
}

export function TimeBar({ state }: { state: GameState }) {
  const hour = timeOfDay(state);
  // Hours since midnight before the first dawn, so the strip always runs forward
  // (through the night at day change) instead of jumping back to 06:00.
  const total = (state.day - 1) * 24 + hour;
  const prev = useRef(total);
  const [duration, setDuration] = useState(0);
  useLayoutEffect(() => {
    const delta = total - prev.current;
    // Animate ordinary actions and the night between two days; jump for undo across
    // days, loading a save or starting a new game.
    setDuration(delta > 0 && delta <= 24 ? (delta > 12 ? 2.4 : 0.8) : delta < 0 && delta > -12 ? 0.5 : 0);
    prev.current = total;
  }, [total]);

  const dawnActions = state.actionsAtDawn ? state.actionsAtDawn.RU + state.actionsAtDawn.UA : 0;
  const actionTicks = Array.from({ length: Math.max(0, dawnActions - 1) }, (_, i) => DAWN_HOUR + ((DUSK_HOUR - DAWN_HOUR) * (i + 1)) / dawnActions);
  const left = state.actionsLeft.RU + state.actionsLeft.UA;
  const title =
    `${clock(hour)}, ${phaseName(hour).toLowerCase()} of day ${state.day}. ` +
    `Time moves on with every action either side spends; dusk falls at 18:00 when both sides are done` +
    (state.winner ? '.' : ` (${left} action${left === 1 ? '' : 's'} left today).`);

  // Draw yesterday, today and tomorrow, keyed by day, so the slide across midnight
  // animates smoothly; the strip is shifted so the time now sits at the pointer.
  const days = [state.day - 1, state.day, state.day + 1];
  return (
    <div className="time-bar" aria-label={title} role="img" title={title}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H}>
        <defs>
          <clipPath id="tb-clip">
            <rect x={0} y={BAND_TOP} width={W} height={BAND_H} rx={4} />
          </clipPath>
        </defs>
        <g clipPath="url(#tb-clip)">
          <g className="tb-strip" style={{ transform: `translateX(${W / 2 - total * PX}px)`, transition: duration ? `transform ${duration}s ease-in-out` : 'none' }}>
            {days.map((d) => (
              <g key={d} transform={`translate(${(d - 1) * 24 * PX},0)`}>
                <DayStrip actionTicks={d === state.day ? actionTicks : []} />
              </g>
            ))}
          </g>
        </g>
        <rect x={0.5} y={BAND_TOP} width={W - 1} height={BAND_H} rx={4} fill="none" stroke="#000a" />
        {/* Fixed pointer in the middle */}
        <line x1={W / 2} y1={BAND_TOP} x2={W / 2} y2={BAND_TOP + BAND_H} stroke="#ef6c00" strokeWidth={2.5} />
        <path d={`M${W / 2 - 5},0 L${W / 2 + 5},0 L${W / 2},${BAND_TOP + 4} Z`} fill="#ef6c00" />
        <path d={`M${W / 2 - 5},${H} L${W / 2 + 5},${H} L${W / 2},${BAND_TOP + BAND_H - 4} Z`} fill="#ef6c00" />
      </svg>
    </div>
  );
}
