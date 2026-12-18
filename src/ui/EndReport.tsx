import { useMemo, useState } from 'react';
import { sideName } from '../engine/game';
import { buildReport, type DaySnapshot, type GameReport, type Honour } from '../engine/report';
import { DATES } from '../engine/rules';
import type { GameState, Side } from '../engine/types';
import { BadgeIcon, SIDE_COLOURS } from './Counter';

// The end-of-game report: the score, a rating of the result, how the war went
// day by day, the key moments and the formations that did the most damage.

const SIDES: Side[] = ['RU', 'UA'];
const dayLabel = (day: number) => (day === 0 ? 'Start' : `Day ${day}`);

interface Series {
  name: string;
  colour: string;
  values: number[];
}

/** A small line chart over the days of the war, with a hover crosshair and tooltip. */
function DayChart({ title, days, series, hover, onHover }: { title: string; days: DaySnapshot[]; series: Series[]; hover: number | null; onHover: (i: number | null) => void }) {
  const W = 320;
  const H = 150;
  const pad = { l: 30, r: series.length > 1 ? 62 : 14, t: 10, b: 22 };
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const top = Math.ceil(max / 10) * 10;
  const n = days.length;
  const x = (i: number) => pad.l + (n <= 1 ? 0 : (i * (W - pad.l - pad.r)) / (n - 1));
  const y = (v: number) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const ticks = [0, top / 2, top];
  const labelDays = days.map((_, i) => i).filter((i) => n <= 8 || i === 0 || i === n - 1 || days[i].day % 3 === 0);
  const tipX = hover !== null ? x(hover) : 0;
  return (
    <figure className="rchart">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title} onMouseLeave={() => onHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e3d6b8" strokeWidth={1} />
            <text x={pad.l - 5} y={y(t) + 3} textAnchor="end" className="rtick">{t}</text>
          </g>
        ))}
        {labelDays.map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="rtick">{days[i].day === 0 ? 'Start' : days[i].day}</text>
        ))}
        {hover !== null && <line x1={tipX} x2={tipX} y1={pad.t} y2={H - pad.b} stroke="#6b5d43" strokeWidth={1} strokeDasharray="3 3" />}
        {series.map((s) => (
          <g key={s.name}>
            <polyline fill="none" stroke={s.colour} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
            {series.length > 1 && (
              <text x={x(n - 1) + 6} y={y(s.values[n - 1]) + 4} className="rlabel">{s.name}</text>
            )}
            {hover !== null && <circle cx={x(hover)} cy={y(s.values[hover])} r={4} fill={s.colour} stroke="#fffaf0" strokeWidth={2} />}
          </g>
        ))}
        {days.map((d, i) => {
          const half = n <= 1 ? W : (W - pad.l - pad.r) / (n - 1) / 2;
          return <rect key={d.day} x={x(i) - half} y={0} width={half * 2} height={H} fill="transparent" onMouseEnter={() => onHover(i)} />;
        })}
      </svg>
      {hover !== null && (
        <div className="rtip" style={{ left: `${Math.min(80, Math.max(20, (tipX / W) * 100))}%` }}>
          <b>{dayLabel(days[hover].day)}</b>
          {series.map((s) => (
            <div key={s.name}>
              <span className="rswatch" style={{ background: s.colour }} /> {s.name}: {s.values[hover]}
            </div>
          ))}
        </div>
      )}
    </figure>
  );
}

function HonourRow({ h }: { h: Honour }) {
  return (
    <li className="rhonour">
      <svg width={26} height={26} viewBox="0 0 26 26" aria-hidden>
        <BadgeIcon badge={h.badge} x={1} y={1} s={24} />
      </svg>
      <span>
        <b>{h.name}</b>
        <span className="small">
          {' '}
          {h.stepsInflicted} enemy step{h.stepsInflicted === 1 ? '' : 's'} in {h.battles} battle{h.battles === 1 ? '' : 's'}
          {h.survived ? '' : ' · destroyed'}
        </span>
      </span>
    </li>
  );
}

export function EndReportView({ report, onReplay, replayDisabled, onNewGame, onClose }: { report: GameReport; onReplay: () => void; replayDisabled: boolean; onNewGame: () => void; onClose: () => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const [allEvents, setAllEvents] = useState(false);
  const c = SIDE_COLOURS[report.winner];
  const events = allEvents ? report.events : report.events.filter((e) => e.major);
  const rows: [string, (s: Side) => number | string][] = [
    ['Attacks made', (s) => report.tally[s].attacks],
    ['Attacks that took ground or forced a retreat', (s) => report.tally[s].attacksWon],
    ['Steps lost', (s) => report.tally[s].stepsLost],
    ['Units destroyed', (s) => report.tally[s].unitsDestroyed],
    ['Towns and cities taken', (s) => report.tally[s].placesTaken],
    ['Units that joined after Day 1', (s) => report.tally[s].reinforcements],
  ];
  return (
    <div className="overlay battle-overlay" onClick={onClose}>
      <div className="battle report" role="dialog" aria-label="End-of-game report" onClick={(e) => e.stopPropagation()}>
        <div className="rbanner" style={{ background: c.fill, color: c.text }}>
          <div className="small">After {report.day} day{report.day === 1 ? '' : 's'} · {DATES[report.day - 1]}</div>
          <h2>{report.rating}</h2>
          <p>{report.reason}</p>
        </div>

        <div className="rscores">
          {SIDES.map((s) => (
            <div key={s} className="bside">
              <div className="bside-head" style={{ background: SIDE_COLOURS[s].fill, color: SIDE_COLOURS[s].text }}>
                {sideName(s)}
                <span className="bside-label">{s === report.winner ? 'wins' : ''}</span>
                <span className="bstrength">{report.score[s].total}</span>
              </div>
              <table className="rlines">
                <tbody>
                  {report.score[s].lines.map((l) => (
                    <tr key={l.label}>
                      <td>{l.label}</td>
                      <td>{l.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
        <div className="small rcenter">
          Victory points: places are worth Kyiv 15, major city 4, port or Donbas town 3, city 1; each enemy step destroyed 1. The rating
          compares the two scores.
        </div>

        {report.complete ? (
          <>
            <div className="rcharts">
              <DayChart
                title="Victory points of ground Russia held"
                days={report.timeline}
                series={[{ name: 'Russia', colour: SIDE_COLOURS.RU.fill, values: report.timeline.map((d) => d.ruGains) }]}
                hover={hover}
                onHover={setHover}
              />
              <DayChart
                title="Strength on the map (steps)"
                days={report.timeline}
                series={SIDES.map((s) => ({ name: sideName(s), colour: SIDE_COLOURS[s].fill, values: report.timeline.map((d) => d.strength[s]) }))}
                hover={hover}
                onHover={setHover}
              />
            </div>

            <table className="rtally">
              <thead>
                <tr>
                  <th />
                  {SIDES.map((s) => (
                    <th key={s}>{sideName(s)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, f]) => (
                  <tr key={label}>
                    <td>{label}</td>
                    {SIDES.map((s) => (
                      <td key={s}>{f(s)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="rcols">
              <section>
                <h3>
                  {allEvents ? 'Everything that happened' : 'Key moments'}{' '}
                  <button className="linkish" onClick={() => setAllEvents(!allEvents)}>
                    {allEvents ? 'Show key moments only' : 'Show everything'}
                  </button>
                </h3>
                {events.length === 0 ? (
                  <p className="small">No objective changed hands.</p>
                ) : (
                  <ol className="revents">
                    {events.map((e, i) => (
                      <li key={i}>
                        <span className="rday">{dayLabel(e.day)}</span>
                        <span className="rswatch" style={{ background: SIDE_COLOURS[e.side].fill }} />
                        {e.text}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
              <section>
                <h3>Distinguished formations</h3>
                {SIDES.map((s) => (
                  <div key={s}>
                    <div className="small">{sideName(s)}</div>
                    {report.honours[s].length ? (
                      <ul className="rhonours">
                        {report.honours[s].map((h) => (
                          <HonourRow key={h.unitId} h={h} />
                        ))}
                      </ul>
                    ) : (
                      <p className="small">None destroyed an enemy step.</p>
                    )}
                  </div>
                ))}
              </section>
            </div>
          </>
        ) : (
          <p className="small rcenter">This game was saved before replays were recorded, so losses and the day-by-day story are not available.</p>
        )}

        <div className="battle-foot">
          <button onClick={onReplay} disabled={replayDisabled}>Watch the replay</button>
          <button onClick={onNewGame}>New game</button>
          <button className="primary" onClick={onClose}>View the map</button>
        </div>
      </div>
    </div>
  );
}

/** The report for a finished game, rebuilt once per game. */
export function EndReport({ state, ...props }: { state: GameState; onReplay: () => void; onNewGame: () => void; onClose: () => void }) {
  const report = useMemo(() => buildReport(state), [state]);
  if (!report) return null;
  return <EndReportView report={report} replayDisabled={!!state.noReplay} {...props} />;
}
