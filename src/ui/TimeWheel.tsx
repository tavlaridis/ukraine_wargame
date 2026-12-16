import { useLayoutEffect, useRef, useState } from 'react';
import { DAWN_HOUR, DUSK_HOUR, timeOfDay } from '../engine/game';
import type { GameState } from '../engine/types';

/**
 * Time-of-day wheel: a 24-hour ring hanging upside down from the top of the map.
 * Only its lower two thirds (240°) show at once; the hour at the pointer, at the
 * bottom, is the current time. Time is driven by the game, not the real clock:
 * dawn (06:00) at the start of each day, dusk (18:00) when the last action is spent,
 * and each action spent by either side moves the wheel on by an equal share.
 */

const R = 140; // dial radius
const BAND = 36; // width of the coloured hour band
const CUT = R * 0.5; // the top edge: a chord hiding the upper 120° of the dial
const PAD = 4;
const POINTER = 12;

/**
 * Point on the dial for an hour, at radius r: 0 at the top, hours running
 * anticlockwise, so they read left to right along the bottom where the pointer is.
 */
function pt(hour: number, r: number): [number, number] {
  const a = (hour / 24) * Math.PI * 2;
  return [-Math.sin(a) * r, -Math.cos(a) * r];
}

/** Ring segment between two hours. */
function arc(from: number, to: number, r1: number, r2: number) {
  const large = to - from > 12 ? 1 : 0;
  const [x1, y1] = pt(from, r2);
  const [x2, y2] = pt(to, r2);
  const [x3, y3] = pt(to, r1);
  const [x4, y4] = pt(from, r1);
  return `M${x1},${y1} A${r2},${r2} 0 ${large} 0 ${x2},${y2} L${x3},${y3} A${r1},${r1} 0 ${large} 1 ${x4},${y4} Z`;
}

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

export function TimeWheel({ state }: { state: GameState }) {
  const hour = timeOfDay(state);
  // Hours since the first dawn, so the wheel always turns forward (through the night
  // at day change) instead of spinning back to 06:00.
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

  // The dial hangs from the top edge, upside down: only its lower two thirds show,
  // and the hour at the bottom, under the pointer, is the time now.
  const w = 2 * (R + PAD);
  const top = -CUT;
  const h = R + PAD + POINTER - top;
  const title =
    `${clock(hour)}, ${phaseName(hour).toLowerCase()} of day ${state.day}. ` +
    `Time moves on with every action either side spends; dusk falls at 18:00 when both sides are done` +
    (state.winner ? '.' : ` (${left} action${left === 1 ? '' : 's'} left today).`);

  const r1 = R - BAND;
  const mid = R - BAND / 2;
  return (
    <div className="time-wheel" aria-label={title} role="img">
      <svg viewBox={`${-R - PAD} ${top} ${w} ${h}`} width={w} height={h}>
        <title>{title}</title>
        <g className="tw-dial" style={{ transform: `rotate(${180 + total * 15}deg)`, transition: duration ? `transform ${duration}s ease-in-out` : 'none' }}>
          {/* Night, dawn, day, dusk */}
          <path d={arc(DUSK_HOUR + 1, 24 + DAWN_HOUR - 1, r1, R)} fill="#1b2440" />
          <path d={arc(DAWN_HOUR - 1, DAWN_HOUR + 1, r1, R)} fill="#e7925a" />
          <path d={arc(DAWN_HOUR + 1, DUSK_HOUR - 1, r1, R)} fill="#8cc3e8" />
          <path d={arc(DUSK_HOUR - 1, DUSK_HOUR + 1, r1, R)} fill="#c8643f" />
          <circle r={R} fill="none" stroke="#2b2a26" strokeWidth={1.5} />
          <circle r={r1} fill="none" stroke="#2b2a26" strokeWidth={1.5} />
          {/* Stars on the night side */}
          {[19.5, 20.6, 22.3, 23.2, 1.6, 2.4, 4.2, 4.8].map((t, i) => {
            const [x, y] = pt(t, r1 + 6 + (i % 3) * 9);
            return <circle key={t} cx={x} cy={y} r={i % 2 ? 1 : 1.5} fill="#e8ecff" opacity={0.85} />;
          })}
          {/* Sun at noon, moon at midnight (upright when they pass the pointer) */}
          {(() => {
            const [sx, sy] = pt(12, mid);
            const [mx, my] = pt(0, mid);
            return (
              <>
                <g transform={`translate(${sx},${sy})`}>
                  {Array.from({ length: 8 }, (_, i) => (
                    <line key={i} x1={0} y1={8} x2={0} y2={12} stroke="#f6b81a" strokeWidth={1.8} strokeLinecap="round" transform={`rotate(${i * 45})`} />
                  ))}
                  <circle r={6.5} fill="#ffd54a" stroke="#f6b81a" />
                </g>
                <g transform={`translate(${mx},${my})`}>
                  <path d="M3,-8 A8.5,8.5 0 1 0 3,8 A6.5,6.5 0 1 1 3,-8 Z" fill="#f3efd8" />
                </g>
              </>
            );
          })()}
          {/* Hour and quarter-hour ticks */}
          {Array.from({ length: 96 }, (_, q) => {
            const t = q / 4;
            const hourTick = q % 4 === 0;
            const day = t >= DAWN_HOUR && t <= DUSK_HOUR;
            const [x1, y1] = pt(t, R);
            const [x2, y2] = pt(t, R - (hourTick ? 8 : 4));
            return <line key={q} x1={x1} y1={y1} x2={x2} y2={y2} stroke={day ? '#2b2a26' : '#c9cfe6'} strokeWidth={hourTick ? 1.4 : 0.7} />;
          })}
          {/* Hour numbers, upright when they are at the pointer */}
          {Array.from({ length: 24 }, (_, i) => i)
            .filter((i) => i !== 0 && i !== 12)
            .map((i) => {
              const [x, y] = pt(i, mid + 2);
              const day = i > DAWN_HOUR && i < DUSK_HOUR;
              return (
                <text key={i} x={x} y={y} className="tw-hour" fill={day ? '#2b2a26' : '#f4efe3'} transform={`rotate(${180 - i * 15} ${x} ${y})`}>
                  {String(i).padStart(2, '0')}
                </text>
              );
            })}
          {/* One notch per action of today: the wheel turns one notch per action spent */}
          {actionTicks.map((t) => {
            const [x1, y1] = pt(t, r1);
            const [x2, y2] = pt(t, r1 + 7);
            return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#2b2a26" strokeWidth={2} />;
          })}
        </g>
        {/* Fixed pointer under the bottom of the wheel */}
        <line x1={0} y1={r1 - 2} x2={0} y2={R + 2} stroke="#ef6c00" strokeWidth={2.5} />
        <path d={`M-8,${R + PAD + POINTER} L8,${R + PAD + POINTER} L0,${R + 3} Z`} fill="#ef6c00" stroke="#2b2a26" strokeWidth={1} />
      </svg>
    </div>
  );
}
