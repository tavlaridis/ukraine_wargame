import { useEffect, useMemo, useRef, useState } from 'react';
import { sideName } from '../engine/game';
import { GRAPH } from '../engine/graph';
import type { CombatReport, CombatStep, Side, Unit, Weather } from '../engine/types';
import { BattleScene } from './BattleScene';
import { Counter, COUNTER_H, COUNTER_W, HP_BAR_H, SIDE_COLOURS } from './Counter';
import { reducedMotion } from './motion';
import { play, startBattleAmbience, type SoundName } from './sound';

// The battle screen: plays a battle back beat by beat (odds, each die roll,
// each step lost, retreats, the outcome) and holds the game until the
// player acknowledges the result.

const INTRO_MS = 700;
const ROLL_MS = 1300;
const STEP_MS = 750;

/** Pips for a die face, on a 3×3 grid. */
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

/** The closing sound for a battle's result. */
function outcomeSound(r: CombatReport): SoundName {
  if (r.captured) return 'capture';
  if (r.kind === 'retreat') return 'withdraw';
  if (r.retreated) return 'fallback';
  return 'hold';
}

/** A die that tumbles through random faces, then lands on its value (with a knock, then a hit or miss if the roll decides one). */
function Die({ value, side, tumble, hit }: { value: number; side: Side; tumble: boolean; hit?: boolean }) {
  const [face, setFace] = useState(tumble ? 1 + Math.floor(Math.random() * 6) : value);
  const [landed, setLanded] = useState(!tumble);
  useEffect(() => {
    if (!tumble) return;
    play('dice');
    let after: ReturnType<typeof setTimeout> | undefined;
    const spin = setInterval(() => setFace(1 + Math.floor(Math.random() * 6)), 70);
    const stop = setTimeout(() => {
      clearInterval(spin);
      setFace(value);
      setLanded(true);
      play('dieLand');
      if (hit !== undefined) after = setTimeout(() => play(hit ? 'rollHit' : 'rollMiss'), 120);
    }, 650);
    return () => {
      clearInterval(spin);
      clearTimeout(stop);
      clearTimeout(after);
    };
  }, [tumble, value, hit]);
  const c = SIDE_COLOURS[side];
  return (
    <svg className={`bdie ${landed ? 'landed' : 'tumbling'}`} viewBox="0 0 30 30" width={44} height={44} aria-label={`Rolled ${value}`}>
      <rect x={1} y={1} width={28} height={28} rx={6} fill="#fffdf6" stroke={c.edge} strokeWidth={2} />
      {PIPS[face].map(([x, y], i) => (
        <circle key={i} cx={8 + x * 7} cy={8 + y * 7} r={2.6} fill={c.fill} />
      ))}
    </svg>
  );
}

/** A unit counter on the battle screen, with how it stands after the steps shown so far. */
function BattleUnit({ unit, steps, gone, retreatedTo, hit }: { unit: Unit; steps: number; gone: boolean; retreatedTo?: string; hit: boolean }) {
  const shown = { ...unit, steps: Math.max(0, steps), tired: false };
  return (
    <div className={`bunit ${gone ? "gone" : ""} ${hit ? "hit" : ""}`}>
      <svg viewBox={`-2 -2 ${COUNTER_W + 4} ${COUNTER_H + HP_BAR_H + 4}`} width={COUNTER_W * 1.6} height={(COUNTER_H + HP_BAR_H) * 1.6}>
        <Counter unit={shown} x={0} y={0} />
        {gone && (
          <g stroke="#111" strokeWidth={3} opacity={0.85}>
            <line x1={4} y1={4} x2={COUNTER_W - 4} y2={COUNTER_H - 4} />
            <line x1={4} y1={COUNTER_H - 4} x2={COUNTER_W - 4} y2={4} />
          </g>
        )}
      </svg>
      <div>
        <div className="bunit-name">{unit.name}</div>
        <div className="bunit-state">
          {gone ? 'Destroyed' : retreatedTo ? `Retreated to ${GRAPH.node(retreatedTo).name}` : `${Math.max(0, steps)} of ${unit.maxSteps} steps`}
        </div>
      </div>
    </div>
  );
}

function StepLine({ step, latest, report }: { step: CombatStep; latest: boolean; report: CombatReport }) {
  switch (step.kind) {
    case 'roll':
      return (
        <li className={`bstep roll ${step.hit === true ? 'hit' : step.hit === false ? 'miss' : ''}`}>
          <Die value={step.value} side={step.side} hit={step.hit} tumble={latest && !reducedMotion()} />
          <div>
            <b>{step.label}</b>
            {step.detail && <div className="bdetail">{step.detail}</div>}
            {step.hit !== undefined && <div className="bdetail">{step.hit ? 'Hit!' : 'Miss.'}</div>}
          </div>
        </li>
      );
    case 'loss':
      return (
        <li className={`bstep loss side-${step.side}`}>
          <span className="bmark">{step.destroyed ? '✕' : '−1'}</span>
          {step.name} {step.destroyed ? 'is destroyed.' : `loses a step (${step.stepsLeft} of ${step.maxSteps} left).`}
        </li>
      );
    case 'retreat':
      return (
        <li className={`bstep retreat side-${step.side}`}>
          <span className="bmark">↩</span>
          {step.name} falls back to {GRAPH.node(step.to).name}.
        </li>
      );
    case 'note': {
      const outcome = report.captured || /holds/.test(step.text);
      return (
        <li className={`bstep note ${outcome ? 'outcome' : ''}`}>
          <span className="bmark">•</span>
          {step.text}
        </li>
      );
    }
  }
}

/** Reconstructs the steps of a report saved before the battle screen existed. */
function fallbackSteps(r: CombatReport): CombatStep[] {
  return [
    { kind: 'roll', side: r.attackerSide, label: `Combat roll on the ${r.column} column`, value: r.roll, detail: `Attacker −${r.attackerLosses}, defender −${r.defenderLosses}` },
    { kind: 'note', text: r.captured ? 'Position taken.' : r.retreated ? 'The defender retreats.' : 'The line holds.' },
  ];
}

export function BattleScreen({
  report,
  day,
  weather,
  date,
  next,
  onClose,
}: {
  report: CombatReport;
  day: number;
  weather: Weather;
  date: string;
  /** Who acts once the result is acknowledged, for the button. */
  next: string;
  onClose: () => void;
}) {
  const steps = useMemo(() => report.steps ?? fallbackSteps(report), [report]);
  const [shown, setShown] = useState(reducedMotion() ? steps.length : 0);
  const done = shown >= steps.length;
  const button = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);

  // Reveal one beat at a time; a die roll gets longer so it can land.
  useEffect(() => {
    if (done) return;
    const prev = steps[shown - 1];
    const wait = shown === 0 ? INTRO_MS : prev?.kind === 'roll' ? ROLL_MS : STEP_MS;
    const t = setTimeout(() => {
      const step = steps[shown];
      if (step.kind === 'loss') play(step.destroyed ? 'destroyed' : 'hit');
      else if (step.kind === 'retreat') play('retreat');
      setShown(shown + 1);
    }, wait);
    return () => clearTimeout(t);
  }, [shown, done, steps, report]);

  // Distant gunfire while the battle plays out; it fades as the result comes in.
  const stopAmbience = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (shown >= steps.length) return;
    stopAmbience.current = startBattleAmbience(report.kind === 'retreat' ? 0.7 : 1);
    return () => stopAmbience.current?.();
    // Once per battle screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The result's sound, whether the beats ran out or the player skipped ahead.
  useEffect(() => {
    if (!done) return;
    stopAmbience.current?.();
    const t = setTimeout(() => play(outcomeSound(report)), 200);
    return () => clearTimeout(t);
  }, [done, report]);

  useEffect(() => {
    button.current?.focus();
  }, []);

  // On a short screen the beats scroll, so keep the latest in view.
  useEffect(() => {
    log.current?.scrollTo?.({ top: log.current.scrollHeight });
  }, [shown]);

  const advance = () => (done ? onClose() : setShown(steps.length));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        advance();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  // How each unit stands after the beats shown so far.
  const state = new Map<string, { steps: number; to?: string; hitAt: number }>();
  for (const u of [...(report.attackers ?? []), ...(report.defenders ?? [])]) state.set(u.id, { steps: u.steps, hitAt: -1 });
  steps.slice(0, shown).forEach((s, i) => {
    if (s.kind === 'loss') {
      const u = state.get(s.unitId);
      if (u) {
        u.steps = s.stepsLeft;
        u.hitAt = i;
      }
    } else if (s.kind === 'retreat') {
      const u = state.get(s.unitId);
      if (u) u.to = s.to;
    }
  });

  const attackerSide = report.attackerSide;
  const defenderSide: Side = attackerSide === 'RU' ? 'UA' : 'RU';
  const place = GRAPH.node(report.target).name;
  const isRetreat = report.kind === 'retreat';
  const rollIndex = steps.findIndex((s) => s.kind === 'roll' && /column/.test(s.label));
  const rolled = rollIndex >= 0 && shown > rollIndex;

  const field = useMemo(
    () => {
      const unit = (u: Unit) => ({ id: u.id, type: u.type, side: u.side, steps: u.steps, dugIn: u.dugIn && !isRetreat });
      const tags = GRAPH.node(report.target).tags;
      return {
        setup: {
          attackers: (report.attackers ?? []).map(unit),
          defenders: (report.defenders ?? []).map(unit),
          withdrawal: isRetreat,
          place: tags.includes('major_city') ? ('city' as const) : tags.includes('city') ? ('town' as const) : ('field' as const),
          weather,
          seed: report.target,
        },
        names: new Map([...(report.attackers ?? []), ...(report.defenders ?? [])].map((u) => [u.id, u.short])),
      };
    },
    [report, weather, isRetreat],
  );
  const fieldState = useMemo(
    () => ({
      units: new Map([...state].map(([id, u]) => [id, { steps: u.steps, retreated: u.to !== undefined }])),
      firing: !done,
      captured: done && report.captured,
    }),
    // `state` is worked out afresh from these on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, done, report],
  );

  const column = (side: Side, units: Unit[] | undefined, label: string, value: number) => (
    <div className={`bside side-${side}`}>
      <div className="bside-head" style={{ background: SIDE_COLOURS[side].fill, color: SIDE_COLOURS[side].text }}>
        <span>{sideName(side)}</span>
        <span className="bside-label">{label}</span>
        {!isRetreat && <span className="bstrength">{value}</span>}
      </div>
      <div className="bunits">
        {(units ?? []).map((u) => {
          const st = state.get(u.id)!;
          return <BattleUnit key={`${u.id}-${st.steps}`} unit={u} steps={st.steps} gone={st.steps <= 0} retreatedTo={st.to} hit={st.hitAt === shown - 1} />;
        })}
        {!units?.length && <div className="bdetail">Units not recorded.</div>}
      </div>
    </div>
  );

  const result = report.captured
    ? `${sideName(attackerSide)} takes ${place}`
    : report.retreated
      ? `${sideName(defenderSide)} falls back from ${place}`
      : isRetreat
        ? `${sideName(report.attackerSide)} withdraws`
        : `${sideName(defenderSide)} holds ${place}`;

  return (
    <div className="overlay battle-overlay" role="dialog" aria-modal="true" aria-label={`Battle of ${place}`}>
      <div className="battle">
        <header className="battle-head">
          <div className="small">
            Day {day} · {date}
          </div>
          <h2>{isRetreat ? `Retreat from ${place}` : `Battle of ${place}`}</h2>
          {!isRetreat && (
            <div className="small">
              {sideName(attackerSide)} attacks from {GRAPH.node(report.from).name}
            </div>
          )}
        </header>

        {field.setup.attackers.length + field.setup.defenders.length > 0 && (
          <BattleScene setup={field.setup} state={fieldState} names={field.names} />
        )}

        <div className="battle-sides" ref={log}>
          {column(attackerSide, report.attackers, isRetreat ? 'Retreating' : 'Attacker', report.attack)}
          <div className="bvs">
            {!isRetreat && (
              <div>
                <span className="bodds">{report.column}</span> <span className="small">odds</span>
              </div>
            )}
            {!isRetreat && report.modifiers.length > 0 && (
              <ul className="bmods">
                {report.modifiers.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}

            {report.columnResults && (
              <table className="bcrt" aria-label={`Results on the ${report.column} column`}>
                <thead>
                  <tr>
                    <th>Roll</th>
                    {report.columnResults.map((_, i) => (
                      <th key={i} className={rolled && report.roll === i + 1 ? 'on' : ''}>
                        {i + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>Result</th>
                    {report.columnResults.map(([a, d, r], i) => (
                      <td key={i} className={rolled && report.roll === i + 1 ? 'on' : ''}>
                        <span>A−{a}</span> <span>D−{d}</span>
                        {r ? <span className="bret"> R</span> : null}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            )}

            <ol className="bsteps">
              {steps.slice(0, shown).map((s, i) => (
                <StepLine key={i} step={s} latest={i === shown - 1} report={report} />
              ))}
              {!done && <li className="bstep waiting">…</li>}
            </ol>
          </div>
          {column(defenderSide, report.defenders, isRetreat ? 'Firing' : 'Defender', report.defence)}
        </div>

        <footer className="battle-foot">
          <div className={`bresult ${done ? 'show' : ''}`}>{done ? result : ''}</div>
          <button ref={button} className="primary" onClick={advance}>
            {done ? `Continue · ${next}` : 'Show result'}
          </button>
        </footer>
      </div>
    </div>
  );
}
