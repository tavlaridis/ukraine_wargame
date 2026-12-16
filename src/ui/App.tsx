import { useEffect, useMemo, useState } from 'react';
import {
  airdropTargets,
  applyAction,
  attackTargets,
  canActivate,
  fmtInit,
  newGame,
  objectiveStatus,
  previewCombat,
  reachableNodes,
  sideName,
  suppliedNodes,
  unitsAt,
} from '../engine/game';
import { GRAPH } from '../engine/graph';
import { DATES, LAST_DAY, WEATHER_INFO, WESTERN_AID_DAY } from '../engine/rules';
import type { Action, GameState, Side, Unit } from '../engine/types';
import { deserialiseGame, serialiseGame } from '../engine/save';
import { REINFORCEMENTS } from '../data/units';
import { Board } from './Board';
import { BadgeIcon, SIDE_COLOURS, TypeSymbol } from './Counter';
import { Editor } from './Editor';
import { downloadText, pickTextFile } from './files';
import { Rules } from './Rules';

const SAVE_KEY = 'ukraine-wargame-save-v2';

function loadSaved(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? deserialiseGame(raw) : null;
  } catch {
    // An autosave from an older map or version: start a fresh game.
    return null;
  }
}

export function App() {
  const [mode, setMode] = useState<'game' | 'editor'>('game');
  if (mode === 'editor') return <Editor onExit={() => setMode('game')} />;
  return <Game openEditor={() => setMode('editor')} />;
}

const TYPE_LABEL: Record<Unit['type'], string> = {
  armour: 'Armour',
  mech: 'Mechanised',
  motor: 'Motor rifle / motorised',
  airborne: 'Airborne / air assault',
  marines: 'Marines',
  territorial: 'Territorial Defence',
  guard: 'National Guard',
};

function Game({ openEditor }: { openEditor: () => void }) {
  const [state, setState] = useState<GameState>(() => loadSaved() ?? newGame());
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [dropMode, setDropMode] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<Side | null>(null);
  const [showRules, setShowRules] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem(SAVE_KEY, serialiseGame(state));
  }, [state]);

  function saveToFile() {
    downloadText(`fourteen-days-day${state.day}-${state.active.toLowerCase()}.json`, serialiseGame(state));
    setNotice('Game saved to a file.');
  }

  async function loadFromFile() {
    const text = await pickTextFile();
    if (!text) return;
    try {
      const loaded = deserialiseGame(text);
      setState(loaded);
      setSelected([]);
      setSelectedNode(null);
      setHandoff(loaded.winner ? null : loaded.active);
      setNotice(`Loaded: day ${loaded.day}, ${sideName(loaded.active)} to act.`);
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  // While a move-then-attack is pending, the moved units are the selection.
  const activeSelection = state.pending ? state.pending.unitIds : selected;
  const selectionOk = state.pending ? null : canActivate(state, selected);

  const supplied = useMemo(() => ({ RU: suppliedNodes(state, 'RU'), UA: suppliedNodes(state, 'UA') }), [state]);

  const moveTargets = useMemo(() => {
    if (state.pending || selectionOk || dropMode) return new Set<string>();
    return new Set(reachableNodes(state, selected).keys());
  }, [state, selected, selectionOk, dropMode]);

  const attackSet = useMemo(() => {
    if (!state.pending && (selectionOk || dropMode)) return new Set<string>();
    if (activeSelection.length === 0) return new Set<string>();
    const node = state.units.find((u) => u.id === activeSelection[0])?.node;
    if (!node || !supplied[state.active].has(node)) return new Set<string>();
    return new Set(attackTargets(state, activeSelection));
  }, [state, activeSelection, selectionOk, dropMode, supplied]);

  const dropSet = useMemo(() => {
    if (!dropMode || selectionOk || selected.length !== 1) return new Set<string>();
    return new Set(airdropTargets(state, selected[0]));
  }, [state, selected, selectionOk, dropMode]);

  const preview = hover && attackSet.has(hover) ? previewCombat(state, activeSelection, hover) : null;

  function act(action: Action) {
    try {
      const before = state;
      const next = applyAction(state, action);
      setState(next);
      setError(null);
      setDropMode(false);
      if (next.pending) {
        setSelected(next.pending.unitIds);
        setSelectedNode(next.pending.node);
      } else {
        setSelected([]);
        setSelectedNode(null);
      }
      if (!next.winner && next.day !== before.day) setHandoff(next.active);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function onNodeClick(id: string) {
    setError(null);
    if (state.winner) return;
    if (attackSet.has(id)) return act({ type: 'attack', unitIds: activeSelection, target: id });
    if (state.pending) return;
    if (dropSet.has(id)) return act({ type: 'airdrop', unitId: selected[0], to: id });
    if (moveTargets.has(id)) return act({ type: 'move', unitIds: selected, to: id });
    setSelectedNode(id);
    setDropMode(false);
    const mine = unitsAt(state, id, state.active).filter((u) => !u.acted);
    setSelected(mine.map((u) => u.id));
  }

  function toggleUnit(id: string) {
    if (state.pending) return;
    setDropMode(false);
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  const [confirmNew, setConfirmNew] = useState(false);

  function restart() {
    setConfirmNew(false);
    setState(newGame());
    setSelected([]);
    setSelectedNode(null);
    setHandoff(null);
  }

  const nodeUnits = selectedNode ? unitsAt(state, selectedNode) : [];
  const canDrop =
    !state.pending &&
    !selectionOk &&
    selected.length === 1 &&
    airdropTargets(state, selected[0]).length > 0;
  const obj = objectiveStatus(state);
  const activeColour = SIDE_COLOURS[state.active];

  return (
    <div className="layout">
      <div className="map-area">
        <Board
          state={state}
          selectedNode={selectedNode}
          selectedUnits={activeSelection}
          moveTargets={moveTargets}
          attackTargets={attackSet}
          dropTargets={dropSet}
          onNodeClick={onNodeClick}
          onHover={setHover}
        />
        {preview && hover && (
          <div className="odds-tip">
            <b>Attack {GRAPH.node(hover).name}</b>
            <div>
              {preview.attack} vs {preview.defence} → column <b>{preview.columnLabel}</b>
            </div>
            {preview.modifiers.map((m) => (
              <div key={m} className="mod">
                {m}
              </div>
            ))}
          </div>
        )}
      </div>

      <aside className="panel">
        <header className="day-box">
          <div className="day">
            Day {state.day} / {LAST_DAY} <span className="date">{DATES[state.day - 1]} 2022</span>
          </div>
          <div className="weather" title={WEATHER_INFO[state.weather].note}>
            {WEATHER_INFO[state.weather].label} <span className="note">{WEATHER_INFO[state.weather].note}</span>
          </div>
          <InitiativeTrack value={state.initiative} />
          <div className="actions-row">
            {(['RU', 'UA'] as Side[]).map((s) => (
              <div key={s} className={`actions ${state.active === s ? 'active' : ''}`} style={{ borderColor: SIDE_COLOURS[s].fill }}>
                <span>{sideName(s)}</span>
                <b>{state.passed[s] ? 'passed' : `${state.actionsLeft[s]} actions`}</b>
              </div>
            ))}
          </div>
          {state.day >= WESTERN_AID_DAY && <div className="aid">Western anti-tank aid in effect</div>}
        </header>

        {state.winner ? (
          <div className="winner" style={{ background: SIDE_COLOURS[state.winner].fill, color: SIDE_COLOURS[state.winner].text }}>
            <h2>{sideName(state.winner)} wins</h2>
            <p>{state.winReason}</p>
            <button onClick={restart}>New game</button>
          </div>
        ) : (
          <div className="turn-banner" style={{ background: activeColour.fill, color: activeColour.text }}>
            {sideName(state.active)}'s action
          </div>
        )}

        <section className="objectives">
          <h3>Russian objectives</h3>
          <Objective label="Donetsk & Luhansk" held={obj.donbas.held} total={obj.donbas.total} required />
          <div className="or">and either</div>
          <Objective label="Kyiv" held={obj.kyiv.held} total={obj.kyiv.total} />
          <Objective label="Every port (cut the coast)" held={obj.ports.held} total={obj.ports.total} />
        </section>

        <Upcoming day={state.day} />

        <section className="selection">
          {state.pending ? (
            <>
              <p className="hint">The units just moved next to the enemy. Click a red location to attack, or finish the action.</p>
              <button onClick={() => act({ type: 'endActivation' })}>Don't attack</button>
            </>
          ) : selectedNode ? (
            <>
              <h3>
                {GRAPH.node(selectedNode).name}{' '}
                <span className="owner" style={{ color: SIDE_COLOURS[state.control[selectedNode]].fill }}>
                  ({sideName(state.control[selectedNode])})
                </span>
              </h3>
              {nodeUnits.length === 0 && <p className="hint">No units here.</p>}
              <ul className="unit-list">
                {nodeUnits.map((u) => (
                  <UnitRow
                    key={u.id}
                    unit={u}
                    checked={selected.includes(u.id)}
                    selectable={u.side === state.active && !u.acted}
                    inSupply={supplied[u.side].has(u.node)}
                    onToggle={() => toggleUnit(u.id)}
                  />
                ))}
              </ul>
              {selected.length > 0 && selectionOk && <p className="hint">{selectionOk}</p>}
              {selected.length > 0 && !selectionOk && (
                <p className="hint">
                  Click a <span className="g">green</span> location to move
                  {attackSet.size > 0 && (
                    <>
                      {' '}or a <span className="r">red</span> one to attack
                    </>
                  )}
                  .
                </p>
              )}
              {canDrop && (
                <button className={dropMode ? 'on' : ''} onClick={() => setDropMode((d) => !d)}>
                  {dropMode ? 'Cancel air assault' : 'Air assault (once per game)'}
                </button>
              )}
            </>
          ) : (
            <p className="hint">Click a location with your units to select them.</p>
          )}
          {error && <p className="error">{error}</p>}
        </section>

        {!state.winner && (
          <div className="buttons">
            <button onClick={() => act({ type: 'pass' })} disabled={!!state.pending}>
              Pass for the rest of the day
            </button>
          </div>
        )}

        {state.lastCombat && (
          <section className="combat">
            <h3>Combat at {GRAPH.node(state.lastCombat.target).name}</h3>
            <div>
              {state.lastCombat.attack} vs {state.lastCombat.defence}, column {state.lastCombat.column}, rolled{' '}
              <span className="die">{state.lastCombat.roll}</span>
            </div>
            <div>
              Attacker loses {state.lastCombat.attackerLosses}, defender loses {state.lastCombat.defenderLosses}
              {state.lastCombat.captured ? '. Position taken.' : state.lastCombat.retreated ? '. Defender retreats.' : '. The line holds.'}
            </div>
          </section>
        )}

        <section className="log">
          <h3>War diary</h3>
          <ol>
            {state.log
              .slice(-60)
              .reverse()
              .map((l, i) => (
                <li key={state.log.length - i} className={l.startsWith('—') ? 'day-line' : ''}>
                  {l}
                </li>
              ))}
          </ol>
        </section>

        {notice && (
          <p className="notice" onClick={() => setNotice(null)}>
            {notice}
          </p>
        )}

        <footer className="footer">
          <button onClick={() => setShowRules(true)}>Rules & units</button>
          <button onClick={saveToFile}>Save to file</button>
          <button onClick={loadFromFile}>Load file</button>
          <button onClick={openEditor} title="Map editor: move locations and roads, export map.json">
            Map editor
          </button>
          {confirmNew ? (
            <>
              <span>Abandon this game?</span>
              <button onClick={restart}>Yes, start over</button>
              <button onClick={() => setConfirmNew(false)}>No</button>
            </>
          ) : (
            <button onClick={() => setConfirmNew(true)}>New game</button>
          )}
        </footer>
      </aside>

      {handoff && !state.winner && (
        <div className="overlay" onClick={() => setHandoff(null)}>
          <div className="handoff" style={{ background: SIDE_COLOURS[handoff].fill, color: SIDE_COLOURS[handoff].text }}>
            <div className="small">Day {state.day} · {DATES[state.day - 1]} · {WEATHER_INFO[state.weather].label}</div>
            <h2>{sideName(handoff)} to act</h2>
            <p>{state.actionsLeft[handoff]} actions left today</p>
            <button>Continue</button>
          </div>
        </div>
      )}
      {showRules && <Rules onClose={() => setShowRules(false)} />}
    </div>
  );
}

/** Scheduled reinforcements due at the next dawn. */
function Upcoming({ day }: { day: number }) {
  const next = REINFORCEMENTS.filter((r) => r.day === day + 1);
  if (next.length === 0 || day >= LAST_DAY) return null;
  return (
    <section className="upcoming">
      <h3>Arriving tomorrow</h3>
      {next.map((r) => (
        <div key={r.unit.name} style={{ color: SIDE_COLOURS[r.side].fill }}>
          {r.unit.short} at {GRAPH.node(r.node).name}
        </div>
      ))}
    </section>
  );
}

function Objective({ label, held, total, required }: { label: string; held: number; total: number; required?: boolean }) {
  const done = held === total;
  return (
    <div className={`objective ${done ? 'done' : ''}`}>
      <span>
        {required ? '■ ' : '□ '}
        {label}
      </span>
      <span>
        {held}/{total}
      </span>
    </div>
  );
}

function InitiativeTrack({ value }: { value: number }) {
  const cells = [-3, -2, -1, 0, 1, 2, 3];
  return (
    <div className="init">
      <div className="init-label">Initiative: {fmtInit(value)}</div>
      <div className="init-track">
        {cells.map((c) => (
          <div
            key={c}
            className={`cell ${c === value ? 'on' : ''}`}
            style={c === value ? { background: c > 0 ? SIDE_COLOURS.RU.fill : c < 0 ? SIDE_COLOURS.UA.fill : '#666' } : undefined}
          >
            {c === 0 ? '0' : Math.abs(c)}
          </div>
        ))}
      </div>
      <div className="init-ends">
        <span>Ukraine</span>
        <span>Russia</span>
      </div>
    </div>
  );
}

function UnitRow({
  unit,
  checked,
  selectable,
  inSupply,
  onToggle,
}: {
  unit: Unit;
  checked: boolean;
  selectable: boolean;
  inSupply: boolean;
  onToggle: () => void;
}) {
  const c = SIDE_COLOURS[unit.side];
  const tags = [
    unit.acted && 'acted',
    unit.tired && 'tired',
    unit.dugIn && 'dug in',
    !inSupply && 'OUT OF SUPPLY',
  ].filter(Boolean);
  return (
    <li className={`unit-row ${selectable ? '' : 'disabled'}`} onClick={selectable ? onToggle : undefined}>
      {selectable && <input type="checkbox" checked={checked} readOnly />}
      <svg width={46} height={22}>
        <rect width={46} height={22} rx={3} fill={c.fill} />
        <BadgeIcon badge={unit.badge} x={3} y={3} s={16} />
        <TypeSymbol unit={unit} x={22} y={5} w={20} h={12} stroke={c.text} />
      </svg>
      <div className="unit-info">
        <div className="unit-name">{unit.name}</div>
        <div className="unit-stats">
          {TYPE_LABEL[unit.type]} · Att {unit.attack} Def {unit.defence} MP {unit.mp} · Steps {unit.steps}/{unit.maxSteps}
          {tags.length > 0 && <span className="tags"> · {tags.join(', ')}</span>}
        </div>
      </div>
    </li>
  );
}
