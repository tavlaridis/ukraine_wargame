import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  airdropTargets,
  applyAction,
  attackTargets,
  canActivate,
  canDigIn,
  demolishTargets,
  initiativeHeld,
  newGame,
  objectiveStatus,
  other,
  previewCombat,
  pursuersOf,
  movePlans,
  type MovePlan,
  repairTargets,
  retreatTargets,
  sideName,
  suppliedNodes,
  unitsAt,
  visibleNodes,
} from '../engine/game';
import { GRAPH } from '../engine/graph';
import { supportOn, supportWeight } from '../engine/support';
import { DATES, DIG_IN_DAYS, DUG_IN_MOVE_PENALTY, INITIATIVE_PUSH_COLUMNS, LAST_DAY, LOGISTICS_MAX, PURSUIT_HIT_ROLL, WEATHER_INFO } from '../engine/rules';
import { recordUndo, type UndoEntry } from '../engine/undo';
import { botAction } from '../engine/bot';
import type { Action, CombatReport, GameOptions, GameState, Side } from '../engine/types';
import { deserialiseGame, serialiseGame } from '../engine/save';
import { BattleScreen } from './BattleScreen';
import { ActiveEffects, EventPopup } from './EventPopup';
import { Board } from './Board';
import type { ScreenPoint } from './MapView';
import { COUNTER_H, COUNTER_W, Counter, HP_BAR_H, SIDE_COLOURS } from './Counter';

/** How much larger than on the map the unit cards in the hover tooltip are drawn. */
const CARD_SCALE = 1.7;
import { Editor } from './Editor';
import { SAVE_KEY } from './ErrorScreen';
import { FloatBox } from './FloatBox';
import { InitiativeTrack, SupportTrack, MovePlanTip, Objective, OutcomeRow } from './GameInfo';
import { DIFFICULTY_LABEL, SetupDialog } from './SetupDialog';
import { UnitRow } from './UnitRow';
import { WarDiary } from './WarDiary';
import { readStored, writeStored } from './storage';
import { EndReport } from './EndReport';
import { ReinforcementTicker } from './ReinforcementTicker';
import { TimeBar } from './TimeBar';
import { TurnPlate, TurnSweep } from './TurnSignal';
import { cueAfter, cueFor, type TurnCue } from './turnCue';
import { WeatherBadge, WeatherCard, WeatherIcon, WeatherSky } from './Weather';
import { Replay } from './Replay';
import { downloadText, pickTextFile } from './files';
import { Rules } from './Rules';
import { isMuted, play, setMuted } from './sound';
import { Tutorial, TUTORIAL_SEED } from './Tutorial';

const SEEN_KEY = 'ukraine-wargame-welcomed';

/** Sound effects for what just happened. Under fog, the computer's unseen moves stay silent. */
function soundsFor(before: GameState, action: Action, next: GameState) {
  const cpu = next.options.cpu;
  const human = cpu ? other(cpu) : null;
  const actor = before.active;
  const heard = (node: string) => !next.options.fog || !human || actor === human || visibleNodes(next, human).has(node);
  switch (action.type) {
    case 'move':
      if (heard(action.to)) play('move');
      break;
    case 'airdrop':
      if (heard(action.to)) play('airdrop');
      break;
    case 'repair':
      if (heard(action.to)) play('move');
      break;
    case 'demolish':
      play('bridge');
      break;
    case 'attack':
      // The battle screen plays the dice, hits and outcome.
      play('attack');
      break;
  }
  if (next.winner && !before.winner) {
    setTimeout(() => play(!human || next.winner === human ? 'victory' : 'defeat'), 900);
  } else if (next.day !== before.day) {
    setTimeout(() => play('day'), 600);
  }
}

function loadSaved(): GameState | null {
  try {
    const raw = readStored(SAVE_KEY);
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

function Game({ openEditor }: { openEditor: () => void }) {
  const [state, setState] = useState<GameState>(() => loadSaved() ?? newGame());
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  // A game saved mid move-then-attack opens with all the units that may attack selected.
  const [selected, setSelected] = useState<string[]>(() => state.pending?.unitIds ?? []);
  const [dropMode, setDropMode] = useState(false);
  const [retreatMode, setRetreatMode] = useState(false);
  /** Spend a step of initiative on the next attack (+1 column). */
  const [pushArmed, setPushArmed] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  /** Arrival point under the mouse in the reinforcement ticker, marked on the map. */
  const [arrivalHover, setArrivalHover] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<Side | null>(null);
  /** Two players: announces that the turn changed hands, once any battle or event on screen is closed. */
  const [turnCue, setTurnCue] = useState<{ cue: TurnCue; key: number } | null>(null);
  const cueCount = useRef(0);
  function announce(cue: TurnCue | null) {
    setTurnCue(cue && { cue, key: ++cueCount.current });
  }
  /** A battle being shown. Play waits until the player acknowledges it. */
  const [battle, setBattle] = useState<{ report: CombatReport; key: number; day: number } | null>(null);
  const [showRules, setShowRules] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [replaying, setReplaying] = useState(false);
  const [showReport, setShowReport] = useState(false);
  // Open the end-of-game report when the war is decided (after the last battle screen closes).
  const wasOver = useRef(!!state.winner);
  useEffect(() => {
    if (state.winner && !wasOver.current) setShowReport(true);
    if (!state.winner) setShowReport(false);
    wasOver.current = !!state.winner;
  }, [state.winner]);
  const [muted, setMutedState] = useState(isMuted());
  const [tutorial, setTutorial] = useState(false);
  // The new-game dialog; 'welcome' is the first visit, which also offers the tutorial.
  const [setup, setSetup] = useState<'welcome' | 'new' | 'tutorial' | null>(() => {
    return readStored(SEEN_KEY) ? null : 'welcome';
  });
  const [dayBanner, setDayBanner] = useState<number | null>(null);
  // Events already shown as popups (an index into state.events). A loaded game
  // only shows a decision still waiting for an answer.
  const [eventsShown, setEventsShown] = useState(() => firstUnshown(state));
  const lastDay = useRef(state.day);

  function toggleMute() {
    setMuted(!muted);
    setMutedState(!muted);
  }

  // A banner for each new day (hot-seat already shows the hand-over screen).
  useEffect(() => {
    if (state.day === lastDay.current) return;
    const advanced = state.day === lastDay.current + 1;
    lastDay.current = state.day;
    if (!advanced || state.winner || !state.options.cpu) return;
    setDayBanner(state.day);
    const t = setTimeout(() => setDayBanner(null), 2400);
    return () => clearTimeout(t);
  }, [state.day, state.winner, state.options.cpu]);

  useEffect(() => {
    writeStored(SAVE_KEY, serialiseGame(state));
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
      lastDay.current = loaded.day;
      setTutorial(false);
      setState(loaded);
      setEventsShown(firstUnshown(loaded));
      setBattle(null);
      announce(null);
      setUndoStack([]);
      setSelected(loaded.pending?.unitIds ?? []);
      setSelectedNode(loaded.pending?.node ?? null);
      setError(null);
      setDropMode(false);
      setRetreatMode(false);
      setPushArmed(false);
      setHandoff(loaded.winner || loaded.options.cpu ? null : loaded.active);
      setNotice(`Loaded: day ${loaded.day}, ${sideName(loaded.active)} to act.`);
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  // Hot-seat: the board is drawn through the eyes of the side to act. Once the
  // game is over, everything is revealed.
  // Against the computer, always from the human's side.
  const cpu = state.options.cpu;
  const human: Side | null = cpu ? (cpu === 'RU' ? 'UA' : 'RU') : null;
  const cpuTurn = !!cpu && state.active === cpu && !state.winner;
  const events = state.events ?? [];
  const eventShowing = eventsShown < events.length && !replaying ? events[eventsShown] : null;
  // The computer waits while event popups are read, unless it has to answer one.
  const cpuDeciding = !!cpu && state.decision?.side === cpu;
  const viewer: Side | null = state.winner ? null : (human ?? state.active);
  const seen = useMemo(() => (viewer ? visibleNodes(state, viewer) : null), [state, viewer]);

  // While a move-then-attack is pending, the selection is limited to the units
  // that may join it: the ones that moved plus any idle ones already there.
  const activeSelection = state.pending ? selected.filter((id) => state.pending!.unitIds.includes(id)) : selected;
  const selectionOk = state.pending ? null : canActivate(state, selected);

  const supplied = useMemo(() => ({ RU: suppliedNodes(state, 'RU'), UA: suppliedNodes(state, 'UA') }), [state]);
  const homeSupplied = useMemo(() => ({ RU: suppliedNodes(state, 'RU', true), UA: suppliedNodes(state, 'UA', true) }), [state]);

  const plans = useMemo(() => {
    if (state.pending || selectionOk || dropMode || retreatMode) return new Map<string, MovePlan>();
    return movePlans(state, selected);
  }, [state, selected, selectionOk, dropMode, retreatMode]);
  const moveTargets = useMemo(() => new Set(plans.keys()), [plans]);
  const moveCosts = useMemo(() => new Map([...plans].map(([id, p]) => [id, p.cost])), [plans]);
  const hoverPlan = hover ? plans.get(hover) : undefined;

  const attackSet = useMemo(() => {
    if (!state.pending && (selectionOk || dropMode || retreatMode)) return new Set<string>();
    if (activeSelection.length === 0) return new Set<string>();
    const node = state.units.find((u) => u.id === activeSelection[0])?.node;
    if (!node || !supplied[state.active].has(node)) return new Set<string>();
    return new Set(attackTargets(state, activeSelection));
  }, [state, activeSelection, selectionOk, dropMode, retreatMode, supplied]);

  const airdropSet = useMemo(() => {
    if (!dropMode || selectionOk || selected.length !== 1) return new Set<string>();
    return new Set(airdropTargets(state, selected[0]));
  }, [state, selected, selectionOk, dropMode]);

  const retreatSet = useMemo(() => {
    if (!retreatMode || selectionOk || state.pending) return new Set<string>();
    return new Set(retreatTargets(state, selected));
  }, [state, selected, selectionOk, retreatMode]);

  // Orange targets on the map: air assault or retreat destinations.
  const dropSet = retreatMode ? retreatSet : airdropSet;

  const canSpend = !cpuTurn && !state.winner && !state.decision && initiativeHeld(state, state.active) > 0;
  const pushOn = pushArmed && canSpend;
  const preview = hover && attackSet.has(hover) ? previewCombat(state, activeSelection, hover, pushOn) : null;

  function act(action: Action) {
    try {
      const before = state;
      const next = applyAction(state, action);
      setUndoStack((stack) => recordUndo(stack, before, action, next));
      setState(next);
      soundsFor(before, action, next);
      if (next.lastCombat) setBattle({ report: next.lastCombat, key: next.history.length, day: before.day });
      setError(null);
      setDropMode(false);
      setRetreatMode(false);
      if (action.type === 'attack' || next.day !== before.day) setPushArmed(false);
      if (next.pending) {
        setSelected(next.pending.unitIds);
        setSelectedNode(next.pending.node);
      } else if (next.activation) {
        // Part of a stack moved: keep the rest selected so it can go elsewhere.
        setSelected(next.activation.unitIds);
        setSelectedNode(next.activation.node);
      } else {
        setSelected([]);
        setSelectedNode(null);
      }
      // Two players: hand the screen over at each dawn, and under fog every time the turn changes hands.
      // Otherwise a banner says whose turn it is now.
      const handOver = !next.winner && !next.options.cpu && (next.day !== before.day || (next.options.fog && next.active !== before.active));
      if (handOver) setHandoff(next.active);
      announce(handOver ? null : cueAfter(before, action, next));
    } catch (e) {
      setError((e as Error).message);
      play('error');
    }
  }

  /** Two players on one screen with fog: neither may see the map while the other plays. */
  const hotSeatFog = !cpu && state.options.fog;

  const undo = useCallback(() => {
    const top = undoStack[undoStack.length - 1];
    if (!top) return;
    setUndoStack(undoStack.slice(0, -1));
    setState(top.state);
    // Taking a move back from the hand-over screen returns to the same player; after that, the screen changes hands again.
    setHandoff((h) => (h || !hotSeatFog || top.state.active === state.active ? null : top.state.active));
    announce(!cpu && !hotSeatFog && top.state.active !== state.active ? cueFor(top.state) : null);
    setError(null);
    setDropMode(false);
    setRetreatMode(false);
    if (top.state.pending) {
      setSelected(top.state.pending.unitIds);
      setSelectedNode(top.state.pending.node);
    } else if (top.state.activation) {
      setSelected(top.state.activation.unitIds);
      setSelectedNode(top.state.activation.node);
    } else {
      setSelected([]);
      setSelectedNode(null);
    }
    setNotice(`Undone: ${top.label}.`);
  }, [undoStack, cpu, hotSeatFog, state.active]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || state.pending) return;
      setSelectedNode(null);
      setSelected([]);
      setDropMode(false);
      setRetreatMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.pending]);

  // The computer plays its side after a short pause, so its moves can be followed.
  // After a battle it waits longer, so the result can be read.
  useEffect(() => {
    if (!cpuTurn || replaying || battle || (eventShowing && !cpuDeciding)) return;
    const pause = 550;
    const t = setTimeout(() => {
      try {
        act(botAction(state));
      } catch (e) {
        // Should never happen; pass rather than hang the game.
        console.error(e);
        act({ type: 'pass' });
      }
    }, pause);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, cpuTurn, replaying, battle, eventShowing, cpuDeciding]);

  function closeSelection() {
    setSelectedNode(null);
    setSelected([]);
    setDropMode(false);
    setRetreatMode(false);
  }

  function onNodeClick(id: string) {
    setError(null);
    if (state.winner) return;
    if (cpuTurn) {
      if (selectedNode === id) closeSelection();
      else {
        setSelectedNode(id);
        setSelected([]);
      }
      return;
    }
    if (attackSet.has(id)) return act({ type: 'attack', unitIds: activeSelection, target: id, ...(pushOn ? { push: true } : {}) });
    if (state.pending) return;
    if (retreatSet.has(id)) return act({ type: 'retreat', unitIds: selected, to: id });
    if (dropSet.has(id)) return act({ type: 'airdrop', unitId: selected[0], to: id });
    if (moveTargets.has(id)) return act({ type: 'move', unitIds: selected, to: id });
    const mine = unitsAt(state, id, state.active).filter((u) => !u.acted);
    // Clicking the open location again, or any location that is not a target
    // and holds none of your units, closes the selection.
    if (selectedNode === id || (selectedNode && mine.length === 0)) return closeSelection();
    setSelectedNode(id);
    setDropMode(false);
    setRetreatMode(false);
    setSelected(mine.map((u) => u.id));
    if (mine.length) play('select');
  }

  function onBackgroundClick() {
    setError(null);
    if (!state.pending) closeSelection();
  }

  function toggleUnit(id: string) {
    if (state.pending && !state.pending.unitIds.includes(id)) return;
    setDropMode(false);
    setRetreatMode(false);
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  function startGame(options: GameOptions, seed?: number) {
    writeStored(SEEN_KEY, '1');
    setSetup(null);
    setPushArmed(false);
    const fresh = newGame(seed, options);
    lastDay.current = fresh.day;
    setState(fresh);
    setEventsShown(0);
    setBattle(null);
    announce(null);
    setUndoStack([]);
    setReplaying(false);
    setSelected([]);
    setSelectedNode(null);
    setError(null);
    setDropMode(false);
    setRetreatMode(false);
    setHandoff(options.cpu ? null : fresh.active);
    setNotice(null);
  }

  function startTutorial() {
    startGame({ fog: true, cpu: 'UA', difficulty: 'easy' }, TUTORIAL_SEED);
    setHandoff(null);
    setTutorial(true);
  }

  const nodeUnitsAll = selectedNode ? unitsAt(state, selectedNode) : [];
  // Under fog, enemy units out of sight are listed only as unknown.
  const nodeHidden = selectedNode && seen && !seen.has(selectedNode);
  const nodeUnits = nodeHidden ? nodeUnitsAll.filter((u) => u.side === viewer) : nodeUnitsAll;
  const unknownCount = nodeUnitsAll.length - nodeUnits.length;
  // Bridges and air assaults are actions of their own, not part of a split stack.
  const single = !state.pending && !state.activation && !selectionOk && selected.length === 1 ? selected[0] : null;
  const bridgesToBlow = single ? demolishTargets(state, single) : [];
  const bridgesToSpan = single ? repairTargets(state, single) : [];
  const top = undoStack[undoStack.length - 1];
  const canDrop =
    !state.pending &&
    !state.activation &&
    !selectionOk &&
    selected.length === 1 &&
    airdropTargets(state, selected[0]).length > 0;
  const obj = objectiveStatus(state);
  const activeColour = SIDE_COLOURS[state.active];
  /** Two players on one screen: the frame and banner that say whose turn it is. */
  const showTurn = !cpu && !state.winner;

  // A short summary of the location under the pointer; the full details and
  // orders are in the unit panel on the right.
  const tooltip = (toScreen: (x: number, y: number) => ScreenPoint) => {
    if (!hover || state.winner || attackSet.has(hover)) return null;
    const n = GRAPH.node(hover);
    const p = toScreen(n.x, n.y);
    const all = unitsAt(state, hover);
    const hidden = seen && !seen.has(hover);
    const shown = hidden ? all.filter((u) => u.side === viewer) : all;
    const unknown = all.length - shown.length;
    // Card row plus the tooltip's padding (2 × 10) and border (2 × 2).
    const W = Math.max(220, shown.length * (COUNTER_W + 3) * CARD_SCALE + (shown.length - 1) * 8 + 24);
    const left = Math.min(Math.max(p.left + Math.max(30 * p.scale * p.counterK, 16), 8), p.width - W - 8);
    const tall = 40 + (shown.length ? (COUNTER_H + HP_BAR_H) * CARD_SCALE + 50 : 20) + (unknown ? 18 : 0) + (supportWeight(hover) ? 18 : 0) + (hoverPlan ? 18 * hoverPlan.legs.length + 50 : 0);
    const top = Math.min(Math.max(p.top - 20, 8), p.height - tall - 8);
    return (
      <div className="unit-tip hover-tip" style={{ left, top, width: W }}>
        <h3>
          {n.name} <span className="owner" style={{ color: SIDE_COLOURS[state.control[hover]].fill }}>({sideName(state.control[hover])})</span>
        </h3>
        {shown.length === 0 && unknown === 0 && <div className="hint">No units</div>}
        {shown.length > 0 && (
          <div className="tip-cards">
            {shown.map((u, i) => {
              const alert = !supplied[u.side].has(u.node) ? 'Out of supply' : !homeSupplied[u.side].has(u.node) ? 'Encircled' : null;
              const status = u.dugIn ? 'Dug in' : u.digInDay !== undefined ? 'Digging in' : null;
              return (
                <div key={u.id} className="tip-card" style={{ animationDelay: `${i * 50}ms` }}>
                  <svg
                    viewBox={`-1.5 -1.5 ${COUNTER_W + 3} ${COUNTER_H + HP_BAR_H + 3}`}
                    width={(COUNTER_W + 3) * CARD_SCALE}
                    height={(COUNTER_H + HP_BAR_H + 3) * CARD_SCALE}
                  >
                    <Counter unit={u} x={0} y={0} />
                  </svg>
                  <div className="tip-card-name">{u.name}</div>
                  <div className="tip-card-mp">Moves {u.mp} MP</div>
                  {status && <div className="tip-card-status">{status}</div>}
                  {alert && <div className="tip-card-alert">{alert}</div>}
                </div>
              );
            })}
          </div>
        )}
        {unknown > 0 && <div className="hint">{unknown === 1 ? 'An enemy unit' : `${unknown} enemy units`} out of sight</div>}
        {supportOn(state) && supportWeight(hover) > 0 && <div className="tip-support">Western support: {supportWeight(hover)}</div>}
        {hoverPlan && <MovePlanTip plan={hoverPlan} pursuitDice={pursuitDice} weather={state.weather} />}
      </div>
    );
  };

  const panelNode = state.pending ? state.pending.node : selectedNode;
  const ownHere = panelNode ? unitsAt(state, panelNode, state.active) : [];
  const yourTurn = !cpuTurn && !state.winner;
  const readyHere = ownHere.filter((u) => !u.acted);
  const diggers = yourTurn && panelNode && !state.pending ? canDigIn(state, (selected.length ? selected : ownHere.map((u) => u.id))) : [];
  const canRetreat = yourTurn && !state.pending && !selectionOk && retreatTargets(state, selected).length > 0;
  // Free hits the selected units would draw by leaving contact (move or retreat).
  const selectedUnit = selected.length ? state.units.find((u) => u.id === selected[0]) : undefined;
  const pursuitDice = yourTurn && !state.pending && !selectionOk && selectedUnit ? pursuersOf(state, selectedUnit.node, selectedUnit.side).length : 0;
  const groupMp = selected.length
    ? Math.min(...selected.map((id) => state.units.find((u) => u.id === id)).map((u) => (u ? u.mp - (u.dugIn ? DUG_IN_MOVE_PENALTY : 0) : 0)))
    : 0;

  const stack = !state.pending && yourTurn ? state.activation : null;
  const combatBox = state.lastCombat && !battle ? (
      <section className="float-box combat fresh" key={`combat-${state.history.length}`}>
        {state.lastCombat.kind === 'retreat' ? (
          <>
            <h3>Retreat from {GRAPH.node(state.lastCombat.target).name}</h3>
            <div>
              Free hits rolled{' '}
              {(state.lastCombat.pursuitRolls ?? [state.lastCombat.roll]).map((r, i) => (
                <span key={i} className="die roll">{r}</span>
              ))}{' '}
              ({state.lastCombat.column} hits): {state.lastCombat.attackerLosses ? `−${state.lastCombat.attackerLosses} step${state.lastCombat.attackerLosses > 1 ? 's' : ''}` : 'no losses'}.
            </div>
          </>
        ) : (
          <>
            <h3>Combat at {GRAPH.node(state.lastCombat.target).name}</h3>
            <div>
              {state.lastCombat.attack} vs {state.lastCombat.defence}, column {state.lastCombat.column}, rolled{' '}
              <span className="die roll">{state.lastCombat.roll}</span>
            </div>
            <div>
              Attacker loses {state.lastCombat.attackerLosses}, defender loses {state.lastCombat.defenderLosses}
              {state.lastCombat.captured ? '. Position taken.' : state.lastCombat.retreated ? '. Defender retreats.' : '. The line holds.'}
            </div>
          </>
        )}
        {(
          <button className="linkish" onClick={() => setBattle({ report: state.lastCombat!, key: -state.history.length, day: state.day })}>
            Show the battle again
          </button>
        )}
      </section>
  ) : null;
  const unitPanel = (
    <div className="float-col float-right unit-panel">
      <nav className="float-box menu-box" aria-label="Game menu">
        <button onClick={() => setShowRules(true)}>Rules & units</button>
        <button onClick={() => setSetup('new')}>New game</button>
        <button onClick={() => (state.history.length && !state.winner ? setSetup('tutorial') : startTutorial())}>Tutorial</button>
        <button onClick={saveToFile} title="Save this game to a file">Save</button>
        <button onClick={loadFromFile} title="Load a game from a file">Load</button>
        <button onClick={openEditor} title="Map editor: move locations and roads, export map.json">
          Editor
        </button>
        <button className="sound-toggle" onClick={toggleMute} title={muted ? 'Sound is off' : 'Sound is on'} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
          {muted ? '🔇' : '🔊'}
        </button>
      </nav>
      {stack && (
        <section className="float-box selection split-stack">
          <h4>Splitting the stack at {GRAPH.node(stack.node).name}</h4>
          <p className="hint">
            {stack.unitIds.length === 1 ? 'One unit is still there. It' : `${stack.unitIds.length} units are still there. They`} can move or
            attack somewhere else as part of this same action, or stay put.
          </p>
          <div className="buttons">
            {selectedNode !== stack.node && (
              <button
                onClick={() => {
                  setSelectedNode(stack.node);
                  setSelected(stack.unitIds);
                }}
              >
                Show them
              </button>
            )}
            <button onClick={() => act({ type: 'finishStack' })}>Done, the rest stay</button>
          </div>
        </section>
      )}
      {state.pending ? (
        <section className="float-box selection">
          <h3>{GRAPH.node(state.pending.node).name}</h3>
          <ul className="unit-list">
            {state.pending.unitIds.map((id) => {
              const u = state.units.find((x) => x.id === id);
              return u ? <UnitRow key={id} unit={u} checked={selected.includes(id)} selectable inSupply={supplied[u.side].has(u.node)}
                encircled={!homeSupplied[u.side].has(u.node)} onToggle={() => toggleUnit(id)} /> : null;
            })}
          </ul>
          <p className="hint">
            {state.pending.unitIds.some((id) => !state.units.find((u) => u.id === id)?.acted)
              ? 'The units just moved next to the enemy. Units already here that have not acted can join in (untick any to leave out). Click a red location to attack, or finish the action.'
              : 'The units just moved next to the enemy. Click a red location to attack, or finish the action.'}
          </p>
          <button onClick={() => act({ type: 'endActivation' })}>Don't attack</button>
        </section>
      ) : selectedNode ? (
        <section className="float-box selection">
          <h3>
            {GRAPH.node(selectedNode).name}{' '}
            <span className="owner" style={{ color: SIDE_COLOURS[state.control[selectedNode]].fill }}>
              ({sideName(state.control[selectedNode])})
            </span>
            <button className="tip-close" onClick={closeSelection} title="Close (Esc)">
              ×
            </button>
          </h3>
          {nodeUnits.length === 0 && unknownCount === 0 && <p className="hint">No units here.</p>}
          {unknownCount > 0 && (
            <p className="hint">{unknownCount === 1 ? 'An enemy unit' : `${unknownCount} enemy units`} of unknown type (out of sight).</p>
          )}
          <ul className="unit-list">
            {nodeUnits.map((u) => (
              <UnitRow
                key={u.id}
                unit={u}
                checked={selected.includes(u.id)}
                selectable={yourTurn && u.side === state.active && !u.acted}
                inSupply={supplied[u.side].has(u.node)}
                encircled={!homeSupplied[u.side].has(u.node)}
                onToggle={() => toggleUnit(u.id)}
              />
            ))}
          </ul>

          {yourTurn && readyHere.length > 0 && (
            <div className="group-box">
              <h4>Group</h4>
              <p className="hint">
                {selected.length === 0
                  ? 'Tick units to group them. A group moves and attacks as one action; the units left behind can still go another way in that same action.'
                  : `${selected.length} unit${selected.length > 1 ? 's' : ''} grouped · moves ${groupMp} MP (the slowest unit's)`}
              </p>
              <div className="buttons">
                <button
                  onClick={() => {
                    setSelected(readyHere.map((u) => u.id));
                    setDropMode(false);
                    setRetreatMode(false);
                  }}
                  disabled={selected.length === readyHere.length}
                >
                  Group all ({readyHere.length})
                </button>
                <button
                  onClick={() => {
                    setSelected([]);
                    setDropMode(false);
                    setRetreatMode(false);
                  }}
                  disabled={selected.length === 0}
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {yourTurn && ownHere.length > 0 && (
            <div className="orders">
              <h4>Orders</h4>
              {selected.length > 0 && selectionOk && <p className="hint">{selectionOk}</p>}
              {selected.length > 0 && !selectionOk && !dropMode && !retreatMode && (
                <p className="hint">
                  Click a <span className="g">green</span> location to move
                  {attackSet.size > 0 && (
                    <>
                      {' '}
                      or a <span className="r">red</span> one to attack
                    </>
                  )}
                  .
                </p>
              )}
              <div className="order-buttons">
                <button
                  onClick={() => act({ type: 'digIn', unitIds: diggers })}
                  disabled={diggers.length === 0}
                  title={`Free order. Dug in from dusk ${DIG_IN_DAYS === 1 ? 'tomorrow' : `in ${DIG_IN_DAYS} days`}: attacks here are −1 column. Moving or attacking loses it (moving out costs ${DUG_IN_MOVE_PENALTY} MP); defending does not.`}
                >
                  Dig in{diggers.length ? ` (${diggers.length})` : ''}
                </button>
                {canRetreat && (
                  <button
                    className={retreatMode ? 'on' : ''}
                    onClick={() => {
                      setRetreatMode((r) => !r);
                      setDropMode(false);
                    }}
                    title="Pull back one road to a location you hold. Costs an action; weather does not stop it."
                  >
                    {retreatMode ? 'Cancel retreat' : 'Retreat'}
                  </button>
                )}
                {canDrop && (
                  <button
                    className={dropMode ? 'on' : ''}
                    onClick={() => {
                      setDropMode((d) => !d);
                      setRetreatMode(false);
                    }}
                  >
                    {dropMode ? 'Cancel air assault' : 'Air assault (once per game)'}
                  </button>
                )}
                {bridgesToBlow.map((to) => (
                  <button key={`b-${to}`} onClick={() => act({ type: 'demolish', unitId: single!, to })}>
                    Blow the bridge to {GRAPH.node(to).name} ({state.charges} left)
                  </button>
                ))}
                {bridgesToSpan.map((to) => (
                  <button key={`p-${to}`} onClick={() => act({ type: 'repair', unitId: single!, to })}>
                    Pontoon bridge to {GRAPH.node(to).name} (1 Logistics)
                  </button>
                ))}
              </div>
              {retreatMode && <p className="hint">Click an <span className="o">orange</span> location to pull back to.</p>}
              {pursuitDice > 0 && !dropMode && (
                <p className="hint">
                  Leaving here draws {pursuitDice} free-hit {pursuitDice === 1 ? 'die' : 'dice'} from the enemy next door: each{' '}
                  {PURSUIT_HIT_ROLL}+ costs a step.
                </p>
              )}
              {dropMode && <p className="hint">Click an <span className="o">orange</span> location for the air assault.</p>}
              {ownHere.some((u) => u.digInDay !== undefined) && (
                <p className="hint">Digging in: dug in from dusk on day {Math.min(...ownHere.filter((u) => u.digInDay !== undefined).map((u) => u.digInDay! + DIG_IN_DAYS))}, if they stay put.</p>
              )}
            </div>
          )}
        </section>
      ) : null}
      {error && <p className="float-box error">{error}</p>}
      {combatBox}
      {notice && (
        <p className="float-box notice" onClick={() => setNotice(null)}>
          {notice}
        </p>
      )}
      <FloatBox id="diary" className="log diary-box" collapsed={<h3 className="float-head">War diary</h3>}>
        <WarDiary state={state} viewer={viewer} />
      </FloatBox>
    </div>
  );

  if (replaying) return <Replay final={state} onExit={() => setReplaying(false)} />;

  return (
    <div
      className={`layout floating ${showTurn ? 'turn-frame' : ''}`}
      style={showTurn ? { borderColor: activeColour.fill } : undefined}
    >
      <div className="map-area">
        {tutorial && <Tutorial state={state} selected={activeSelection} onExit={() => setTutorial(false)} />}
        {dayBanner && dayBanner === state.day && (
          <div className="day-banner" key={dayBanner}>
            <b>Day {state.day}</b>
            <span className="banner-wx">
              <WeatherIcon weather={state.weather} size={22} /> {DATES[state.day - 1]} · {WEATHER_INFO[state.weather].label}
            </span>
          </div>
        )}
        <Board
          state={state}
          viewer={viewer}
          selectedNode={selectedNode}
          selectedUnits={activeSelection}
          moveTargets={moveTargets}
          moveCosts={moveCosts}
          moveRoute={hoverPlan?.path ?? null}
          attackTargets={attackSet}
          dropTargets={dropSet}
          onNodeClick={onNodeClick}
          onHover={setHover}
          highlightNode={arrivalHover}
          onBackgroundClick={onBackgroundClick}
          overlay={tooltip}
        />
        <WeatherSky weather={state.weather} />
        {!state.winner && <ReinforcementTicker state={state} onHoverNode={setArrivalHover} />}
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
            {preview.logisticsCost > 0 && (
              <div className={preview.logisticsCost > state.logistics ? 'error' : 'mod'}>
                Costs {preview.logisticsCost} Logistics (pool: {state.logistics})
              </div>
            )}
            <OutcomeRow column={preview.column} />
          </div>
        )}
      </div>

      {showTurn && <TurnPlate state={state} />}
      {showTurn && turnCue && !battle && !eventShowing && !handoff && !setup && (
        <TurnSweep key={turnCue.key} cue={turnCue.cue} onDone={() => setTurnCue(null)} />
      )}

      <div className="date-corner day">
        <span title="Day of the war">
          Day {state.day} / {LAST_DAY} <span className="date">{DATES[state.day - 1]} 2022</span>
        </span>
        <TimeBar state={state} />
      </div>

      <div className="float-col float-left game-panel">
        <FloatBox id="weather" className="weather-box" collapsed={<WeatherBadge state={state} />}>
          <WeatherCard state={state} />
          <ActiveEffects state={state} />
        </FloatBox>

        <section className="float-box day-box turn-box">
        {state.winner ? (
          <div className="winner" style={{ background: SIDE_COLOURS[state.winner].fill, color: SIDE_COLOURS[state.winner].text }}>
            <h2>{sideName(state.winner)} wins</h2>
            <p>{state.winReason}</p>
            <div className="buttons center">
              <button onClick={() => setShowReport(true)}>Show the report</button>
              <button onClick={() => setReplaying(true)} disabled={!!state.noReplay} title={state.noReplay ? 'Saved before replays were recorded' : ''}>
                Watch the replay
              </button>
              <button onClick={() => setSetup('new')}>New game</button>
            </div>
          </div>
        ) : (
          <div className="turn-banner" style={{ background: activeColour.fill, color: activeColour.text }}>
            {cpuTurn ? <span className="thinking">{sideName(state.active)} (computer) is thinking</span> : `${sideName(state.active)}'s action`}
          </div>
        )}
          <InitiativeTrack value={state.initiative} />
          {canSpend && (
            <div className="init-spend" title="Each step you spend moves the track one step toward the enemy: one action fewer for you tomorrow, and they may move first.">
              <label>
                <input type="checkbox" checked={pushArmed} onChange={(e) => setPushArmed(e.target.checked)} /> Push the next attack (+
                {INITIATIVE_PUSH_COLUMNS} column, 1 step)
              </label>
              {state.seized === state.active ? (
                <div className="seized">Moment seized: you act again after this action.</div>
              ) : (
                <button
                  onClick={() => act({ type: 'seize' })}
                  disabled={!!state.pending || !!state.activation || state.actionsLeft[state.active] < 2}
                  title="Spend 1 step of initiative: take your next two actions in a row, before the enemy can answer."
                >
                  Seize the moment (act twice, 1 step)
                </button>
              )}
            </div>
          )}
          <div className="actions-row">
            {(['RU', 'UA'] as Side[]).map((s) => (
              <div key={s} className={`actions ${state.active === s ? 'active' : ''}`} style={{ borderColor: SIDE_COLOURS[s].fill }}>
                <span>{sideName(s)}</span>
                <b>{state.passed[s] ? 'passed' : `${state.actionsLeft[s]} actions`}</b>
              </div>
            ))}
          </div>
          <div className="logistics" title="Russian attacks far from the border cost Logistics. Refills each dawn.">
            Russian Logistics{' '}
            <span className="pips">
              {Array.from({ length: LOGISTICS_MAX }, (_, i) => (
                <span key={i} className={i < state.logistics ? 'on' : ''} />
              ))}
            </span>{' '}
            {state.logistics}/{LOGISTICS_MAX}
            {state.logisticsDry && <b> · ran dry today</b>}
          </div>
          <SupportTrack state={state} />
          <div className="charges">
            Ukrainian demolition charges: {state.charges}
            {state.options.fog ? ' · Fog of war on' : ''}
          </div>
          {cpu && (
            <div className="difficulty" title={DIFFICULTY_LABEL[state.options.difficulty ?? 'normal']}>
              Computer plays {sideName(cpu)} · {(state.options.difficulty ?? 'normal').replace(/^./, (c) => c.toUpperCase())}
            </div>
          )}
        {!state.winner && (
          <div className="buttons turn-buttons">
            <button onClick={() => act({ type: 'pass' })} disabled={!!state.pending || cpuTurn}>
              Pass for the rest of the day
            </button>
            <button
              onClick={undo}
              disabled={!top}
              title={top ? 'Ctrl+Z. Moves can be taken back until the other side acts. Attacks and anything that revealed enemy units cannot.' : 'Nothing to undo: attacks, the end of the day, and moves that revealed enemy units cannot be undone, and the other side has acted since.'}
            >
              {top ? `Undo ${top.label}` : 'Undo'}
            </button>
          </div>
        )}
        </section>

        <FloatBox id="objectives" title="Russian objectives" className="objectives">
          <Objective label="Donetsk & Luhansk" held={obj.donbas.held} total={obj.donbas.total} required />
          <div className="or">and either</div>
          <Objective label="Kyiv" held={obj.kyiv.held} total={obj.kyiv.total} />
          <Objective label="Every port (cut the coast)" held={obj.ports.held} total={obj.ports.total} />
        </FloatBox>
      </div>

      {unitPanel}

      {battle && (
        <BattleScreen
          key={battle.key}
          report={battle.report}
          day={battle.day}
          date={DATES[battle.day - 1]}
          next={
            state.winner
              ? 'the war is decided'
              : state.options.cpu === state.active
                ? `${sideName(state.active)} (computer) to act`
                : `${sideName(state.active)} to act`
          }
          onClose={() => setBattle(null)}
        />
      )}
      {eventShowing && !battle && !handoff && !setup && (
        <EventPopup
          key={eventsShown}
          event={eventShowing}
          canDecide={!!state.decision && state.decision.eventId === eventShowing.id && !cpuDeciding}
          waiting={cpuDeciding}
          onDecide={(option) => act({ type: 'decide', option })}
          onClose={() => setEventsShown((n) => n + 1)}
          remaining={events.length - eventsShown - 1}
          viewer={viewer}
        />
      )}
      {handoff && !state.winner && hotSeatFog && <div className="curtain" />}
      {handoff && !state.winner && !battle && (
        <div className="overlay" onClick={() => setHandoff(null)}>
          <div className="handoff" style={{ background: SIDE_COLOURS[handoff].fill, color: SIDE_COLOURS[handoff].text }}>
            <div className="small">Day {state.day} · {DATES[state.day - 1]} · {WEATHER_INFO[state.weather].label}</div>
            <h2>{sideName(handoff)} to act</h2>
            <p>{state.actionsLeft[handoff]} actions left today</p>
            <button>Continue</button>
            {hotSeatFog && top && top.side !== handoff && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  undo();
                }}
              >
                Undo {top.label}
              </button>
            )}
          </div>
        </div>
      )}
      {showReport && state.winner && !battle && (
        <EndReport
          state={state}
          onReplay={() => {
            setShowReport(false);
            setReplaying(true);
          }}
          onNewGame={() => {
            setShowReport(false);
            setSetup('new');
          }}
          onClose={() => setShowReport(false)}
        />
      )}
      {showRules && <Rules onClose={() => setShowRules(false)} />}
      {setup === 'tutorial' && (
        <div className="overlay">
          <div className="welcome" role="dialog" aria-label="Start the tutorial">
            <h2>Tutorial</h2>
            <p>The tutorial starts a new game. This abandons the game in progress; use Save first if you want to come back to it.</p>
            <div className="buttons">
              <button className="primary" autoFocus onClick={() => setSetup(null)}>
                Keep playing
              </button>
              <button onClick={startTutorial}>Start the tutorial</button>
            </div>
          </div>
        </div>
      )}
      {setup && setup !== 'tutorial' && (
        <SetupDialog
          welcome={setup === 'welcome'}
          initial={state.options}
          onStart={(o) => {
            setTutorial(false);
            startGame(o);
          }}
          onTutorial={startTutorial}
          onCancel={() => {
            writeStored(SEEN_KEY, '1');
            setSetup(null);
          }}
        />
      )}
    </div>
  );
}

/** The first event not yet shown: in a loaded game, only an unanswered decision. */
function firstUnshown(state: GameState): number {
  const events = state.events ?? [];
  if (state.decision) {
    for (let i = events.length - 1; i >= 0; i--) if (events[i].id === state.decision.eventId) return i;
  }
  return events.length;
}
