import { useLayoutEffect, useRef, useState } from 'react';
import { DAWN_HOUR, DUSK_HOUR, timeOfDay } from '../engine/game';
import type { GameState } from '../engine/types';

/**
 * Time-of-day wheel: a 24-hour dial turning behind a window at the top of the map.
 * Only the upper two thirds of the dial (240°) show at once; the hour under the
 * pointer is the current time. Time is driven by the game, not the real clock:
 * dawn (06:00) at the start of each day, dusk (18:00) when the last action is spent,
 * and each action spent by either side moves the wheel on by an equal share.
 */

const R = 86; // dial radius
const BAND = 34; // width of the coloured hour band
const CUT = R * 0.5; // the window's bottom edge: a chord hiding the lower 120° of the dial
const PAD = 6;

/** Point on the dial for an hour (0 at the top, clockwise), at radius r. */
function pt(hour: number, r: number): [number, number] {
  const a = (hour / 24) * Math.PI * 2;
  return [Math.sin(a) * r, -Math.cos(a) * r];
}

/** Ring segment between two hours. */
function arc(from: number, to: number, r1: number, r2: number) {
  const large = to - from > 12 ? 1 : 0;
  const [x1, y1] = pt(from, r2);
  const [x2, y2] = pt(to, r2);
  const [x3, y3] = pt(to, r1);
  const [x4, y4] = pt(from, r1);
  return `M${x1},${y1} A${r2},${r2} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${r1},${r1} 0 ${large} 0 ${x4},${y4} Z`;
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

  const w = 2 * (R + PAD);
  const h = R + PAD + CUT;
  const title =
    `${clock(hour)}, ${phaseName(hour).toLowerCase()} of day ${state.day}. ` +
    `Time moves on with every action either side spends; dusk falls at 18:00 when both sides are done` +
    (state.winner ? '.' : ` (${left} action${left === 1 ? '' : 's'} left today).`);

  return (
    <div className="time-wheel" title={title} aria-label={title} role="img">
      <svg viewBox={`${-R - PAD} ${-R - PAD} ${w} ${h}`} width={w} height={h}>
        <defs>
          <clipPath id="tw-window">
            <rect x={-R - PAD} y={-R - PAD} width={w} height={h} />
          </clipPath>
          <linearGradient id="tw-shade" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity="0.55" />
            <stop offset="0.22" stopColor="#000" stopOpacity="0" />
            <stop offset="0.78" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        <g clipPath="url(#tw-window)">
          <g className="tw-dial" style={{ transform: `rotate(${-total * 15}deg)`, transition: duration ? `transform ${duration}s ease-in-out` : 'none' }}>
            <circle r={R} fill="#1b2440" />
            {/* Night, dawn, day, dusk */}
            <path d={arc(DUSK_HOUR + 1, 24 + DAWN_HOUR - 1, R - BAND, R)} fill="#1b2440" />
            <path d={arc(DAWN_HOUR - 1, DAWN_HOUR + 1, R - BAND, R)} fill="#e7925a" />
            <path d={arc(DAWN_HOUR + 1, DUSK_HOUR - 1, R - BAND, R)} fill="#8cc3e8" />
            <path d={arc(DUSK_HOUR - 1, DUSK_HOUR + 1, R - BAND, R)} fill="#c8643f" />
            {/* Stars on the night side */}
            {[19.6, 21, 22.4, 23.3, 0.8, 2.2, 3.5, 4.4].map((s, i) => {
              const [x, y] = pt(s, R - 8 - (i % 3) * 5);
              return <circle key={s} cx={x} cy={y} r={i % 2 ? 0.9 : 1.3} fill="#e8ecff" opacity={0.8} />;
            })}
            {/* Sun at noon, moon at midnight */}
            {(() => {
              const [sx, sy] = pt(12, R - BAND / 2);
              const [mx, my] = pt(0, R - BAND / 2);
              return (
                <>
                  <g transform={`translate(${sx},${sy})`}>
                    {Array.from({ length: 8 }, (_, i) => (
                      <line key={i} x1={0} y1={7} x2={0} y2={10} stroke="#f6b81a" strokeWidth={1.6} strokeLinecap="round" transform={`rotate(${i * 45})`} />
                    ))}
                    <circle r={5.5} fill="#ffd54a" stroke="#f6b81a" />
                  </g>
                  <g transform={`translate(${mx},${my}) rotate(180)`}>
                    <path d="M3,-7 A7.5,7.5 0 1 0 3,7 A5.5,5.5 0 1 1 3,-7 Z" fill="#f3efd8" />
                  </g>
                </>
              );
            })()}
            {/* Hour ticks and labels (the sun and moon mark 12 and 00) */}
            {Array.from({ length: 24 }, (_, i) => {
              const major = i % 3 === 0;
              const [x1, y1] = pt(i, R);
              const [x2, y2] = pt(i, R - (major ? 6 : 3));
              const day = i >= DAWN_HOUR && i <= DUSK_HOUR;
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={day ? '#2b2a26' : '#c9cfe6'} strokeWidth={major ? 1.4 : 0.8} />;
            })}
            {[3, 6, 9, 15, 18, 21].map((i) => {
              const [x, y] = pt(i, R - 15);
              const day = i > DAWN_HOUR && i < DUSK_HOUR;
              return (
                <text key={i} x={x} y={y} className="tw-hour" fill={day ? '#2b2a26' : '#f4efe3'} transform={`rotate(${i * 15} ${x} ${y})`}>
                  {String(i).padStart(2, '0')}
                </text>
              );
            })}
            {/* One notch per action of today: the wheel moves one notch per action spent */}
            {actionTicks.map((t) => {
              const [x1, y1] = pt(t, R - BAND);
              const [x2, y2] = pt(t, R - BAND + 5);
              return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#2b2a26" strokeWidth={1.6} />;
            })}
          </g>
          {/* Hub (does not turn) */}
          <circle r={R - BAND - 1} fill="#2b2a26" stroke="#5b4a2c" strokeWidth={2} />
          <text y={-5} className="tw-time">
            {clock(hour)}
          </text>
          <text y={11} className="tw-phase">
            {phaseName(hour)}
          </text>
          {/* Curved-glass shading at the window's edges */}
          <rect x={-R - PAD} y={-R - PAD} width={w} height={h} fill="url(#tw-shade)" pointerEvents="none" />
        </g>
        {/* Fixed pointer at the top of the window */}
        <path d={`M-6,${-R - PAD} L6,${-R - PAD} L0,${-R + 7} Z`} fill="#ef6c00" stroke="#2b2a26" strokeWidth={1} />
      </svg>
    </div>
  );
}
