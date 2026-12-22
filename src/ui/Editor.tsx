import { useEffect, useMemo, useState } from 'react';
import { EDGE_TYPES, GAME_MAP, NODE_TAGS, formatMap, parseMap, validateMap } from '../data/map';
import { REINFORCEMENTS, SETUP, TERRITORIAL_DEFENCE } from '../data/units';
import type { GameMap, MapEdge, MapNode, NodeTag } from '../engine/types';
import { downloadText, pickTextFile } from './files';
import { dropOldDraft, openDraft, saveDraft } from './mapDraft';
import { MapView } from './MapView';

// Map editor: drag locations, edit names and tags, add and remove links, then
// export map.json and commit it as src/data/map.json.

const TAG_HELP: Record<NodeTag, string> = {
  city: 'City (defence ×1.5)',
  major_city: 'Major city (defence ×2, feeds its own garrison)',
  port: 'Port (coastline objective)',
  kyiv: 'Kyiv objective',
  donbas: 'Donetsk / Luhansk objective',
  supply_ru: 'Russian supply depot',
  supply_ua: 'Ukrainian supply source (western rear)',
  foreign: 'Russia / Belarus (closed to Ukraine)',
  airfield: 'Airfield',
};

/** Node ids the scenario places units on: removing or renaming them breaks the game. */
const SCENARIO_NODES = new Set([...SETUP, ...REINFORCEMENTS].map((p) => p.node).concat(TERRITORIAL_DEFENCE.map((t) => t.node)));

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

export function Editor({ onExit }: { onExit: () => void }) {
  const [opened] = useState(openDraft);
  const [map, setMap] = useState<GameMap>(opened.map);
  /** A draft started from an older version of the built-in map. */
  const [oldDraft, setOldDraft] = useState(opened.old);
  const [draftKept, setDraftKept] = useState(true);
  const [selNode, setSelNode] = useState<string | null>(null);
  const [selEdge, setSelEdge] = useState<number | null>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [addMode, setAddMode] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraftKept(saveDraft(map));
  }, [map]);

  const problems = useMemo(() => {
    const errs = validateMap(map);
    const ids = new Set(map.nodes.map((n) => n.id));
    for (const id of SCENARIO_NODES) if (!ids.has(id)) errs.push(`The scenario places units at "${id}", which no longer exists.`);
    return errs;
  }, [map]);

  const node = selNode ? map.nodes.find((n) => n.id === selNode) ?? null : null;
  const edge = selEdge != null ? map.edges[selEdge] ?? null : null;
  const changed = formatMap(map) !== formatMap(GAME_MAP);

  const updateNode = (id: string, patch: Partial<MapNode>) =>
    setMap((m) => ({ ...m, nodes: m.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }));

  const updateEdge = (i: number, patch: Partial<MapEdge>) =>
    setMap((m) => ({ ...m, edges: m.edges.map((e, j) => (j === i ? { ...e, ...patch } : e)) }));

  function renameId(oldId: string, raw: string) {
    const id = slug(raw);
    if (!id || id === oldId) return;
    if (map.nodes.some((n) => n.id === id)) return setMessage(`The id "${id}" is already used.`);
    setMap((m) => ({
      nodes: m.nodes.map((n) => (n.id === oldId ? { ...n, id } : n)),
      edges: m.edges.map((e) => ({ ...e, a: e.a === oldId ? id : e.a, b: e.b === oldId ? id : e.b })),
    }));
    setSelNode(id);
  }

  function onNodeClick(id: string) {
    setMessage(null);
    if (linkMode && selNode && selNode !== id) {
      const i = map.edges.findIndex((e) => (e.a === selNode && e.b === id) || (e.a === id && e.b === selNode));
      if (i >= 0) {
        setMap((m) => ({ ...m, edges: m.edges.filter((_, j) => j !== i) }));
        setMessage('Link removed.');
        setSelEdge(null);
      } else {
        setMap((m) => ({ ...m, edges: [...m.edges, { a: selNode, b: id, type: 'road' }] }));
        setSelEdge(map.edges.length);
        setMessage('Link added. Choose its type below.');
      }
      return;
    }
    setSelNode(id);
    setSelEdge(null);
  }

  function onBackgroundClick(x: number, y: number) {
    if (!addMode) {
      setSelNode(null);
      setSelEdge(null);
      return;
    }
    let n = 1;
    while (map.nodes.some((m) => m.id === `new_${n}`)) n++;
    const id = `new_${n}`;
    setMap((m) => ({ ...m, nodes: [...m.nodes, { id, name: `New location ${n}`, x, y, tags: [], owner: 'UA' }] }));
    setSelNode(id);
    setSelEdge(null);
    setAddMode(false);
  }

  function deleteNode(id: string) {
    if (SCENARIO_NODES.has(id)) return setMessage('Units start or arrive here, so it cannot be deleted. Edit src/data/units.ts first.');
    setMap((m) => ({ nodes: m.nodes.filter((n) => n.id !== id), edges: m.edges.filter((e) => e.a !== id && e.b !== id) }));
    setSelNode(null);
  }

  async function importMap() {
    const text = await pickTextFile();
    if (!text) return;
    try {
      setMap(parseMap(JSON.parse(text)));
      setSelNode(null);
      setSelEdge(null);
      setMessage('Map loaded.');
    } catch (e) {
      setMessage(`Could not load that map: ${(e as Error).message}`);
    }
  }

  async function copyJson() {
    try {
      await navigator.clipboard.writeText(formatMap(map));
      setMessage('map.json copied to the clipboard.');
    } catch {
      setMessage('The browser blocked the clipboard. Use Download instead.');
    }
  }

  const links = node
    ? map.edges.map((e, i) => ({ e, i })).filter(({ e }) => e.a === node.id || e.b === node.id)
    : [];
  const nameOf = (id: string) => map.nodes.find((n) => n.id === id)?.name ?? id;

  return (
    <div className="layout">
      <div className="map-area">
        <MapView
          map={map}
          selectedNode={selNode}
          selectedEdge={selEdge}
          onNodeClick={onNodeClick}
          onEdgeClick={(i) => {
            setSelEdge(i);
            setSelNode(null);
          }}
          onBackgroundClick={onBackgroundClick}
          onNodeMove={(id, x, y) => updateNode(id, { x, y })}
        />
      </div>
      <aside className="panel editor">
        <header className="day-box">
          <div className="day">Map editor</div>
          <p className="hint">
            Drag locations to move them. Click a location to edit it, or a road to change its type. Scroll to zoom, drag the
            background to pan. Your draft is kept in this browser.
          </p>
          <div className="buttons wrap">
            <button className={addMode ? 'on' : ''} onClick={() => setAddMode((a) => !a)}>
              {addMode ? 'Click the map to place it…' : 'Add location'}
            </button>
            <button className={linkMode ? 'on' : ''} disabled={!selNode && !linkMode} onClick={() => setLinkMode((l) => !l)}>
              {linkMode ? 'Linking: click another location' : 'Link / unlink'}
            </button>
          </div>
        </header>

        {!draftKept && <p className="notice">This browser is not letting the editor keep a draft. Download the map before you leave.</p>}
        {message && <p className="notice">{message}</p>}
        {oldDraft && (
          <section className="selection">
            <h3>Older draft</h3>
            <p className="hint">
              You have a draft that may be based on an older version of the game's map ({oldDraft.nodes.length} locations; the map now has{' '}
              {GAME_MAP.nodes.length}). Exporting it would undo changes made to the map since.
            </p>
            <div className="buttons wrap">
              <button
                onClick={() => {
                  setMap(oldDraft);
                  setSelNode(null);
                  setSelEdge(null);
                  setMessage('Older draft opened.');
                }}
              >
                Open it
              </button>
              <button
                onClick={() => {
                  dropOldDraft();
                  setOldDraft(null);
                }}
              >
                Delete it
              </button>
            </div>
          </section>
        )}

        {node && (
          <section className="selection">
            <h3>Location</h3>
            <label className="field">
              Name
              <input value={node.name} onChange={(e) => updateNode(node.id, { name: e.target.value })} />
            </label>
            <label className="field">
              Id
              <input
                key={node.id}
                defaultValue={node.id}
                disabled={SCENARIO_NODES.has(node.id)}
                title={SCENARIO_NODES.has(node.id) ? 'Units are placed here by id, so it cannot be renamed.' : ''}
                onBlur={(e) => renameId(node.id, e.target.value)}
              />
            </label>
            <div className="field">
              Position {node.x}, {node.y}
            </div>
            <label className="field">
              Held at start by
              <select value={node.owner} onChange={(e) => updateNode(node.id, { owner: e.target.value as MapNode['owner'] })}>
                <option value="UA">Ukraine</option>
                <option value="RU">Russia</option>
              </select>
            </label>
            <div className="tags-grid">
              {NODE_TAGS.map((t) => (
                <label key={t} title={TAG_HELP[t]}>
                  <input
                    type="checkbox"
                    checked={node.tags.includes(t)}
                    onChange={(e) =>
                      updateNode(node.id, { tags: e.target.checked ? [...node.tags, t] : node.tags.filter((x) => x !== t) })
                    }
                  />{' '}
                  {TAG_HELP[t]}
                </label>
              ))}
            </div>
            <h3>Links</h3>
            <ul className="links">
              {links.map(({ e, i }) => (
                <li key={i}>
                  <span>{nameOf(e.a === node.id ? e.b : e.a)}</span>
                  <EdgeTypeSelect value={e.type} onChange={(type) => updateEdge(i, { type })} />
                  <button onClick={() => setMap((m) => ({ ...m, edges: m.edges.filter((_, j) => j !== i) }))}>✕</button>
                </li>
              ))}
            </ul>
            <button className="danger" onClick={() => deleteNode(node.id)}>
              Delete location
            </button>
          </section>
        )}

        {edge && selEdge != null && (
          <section className="selection">
            <h3>
              Link {nameOf(edge.a)} – {nameOf(edge.b)}
            </h3>
            <div className="buttons">
              <EdgeTypeSelect value={edge.type} onChange={(type) => updateEdge(selEdge, { type })} />
              <button
                className="danger"
                onClick={() => {
                  setMap((m) => ({ ...m, edges: m.edges.filter((_, j) => j !== selEdge) }));
                  setSelEdge(null);
                }}
              >
                Delete link
              </button>
            </div>
          </section>
        )}

        <section className="objectives">
          <h3>Check</h3>
          <div>
            {map.nodes.length} locations, {map.edges.length} links{changed ? ' (changed from the built-in map)' : ''}.
          </div>
          {problems.length === 0 ? <div className="ok">No problems found.</div> : problems.map((p) => <div key={p} className="error">{p}</div>)}
        </section>

        <section className="selection">
          <h3>Export</h3>
          <p className="hint">Save as src/data/map.json in the repository to make it the game map.</p>
          <div className="buttons wrap">
            <button onClick={() => downloadText('map.json', formatMap(map))}>Download map.json</button>
            <button onClick={copyJson}>Copy JSON</button>
            <button onClick={importMap}>Load a map file</button>
            <button
              onClick={() => {
                setMap(structuredClone(GAME_MAP));
                setSelNode(null);
                setSelEdge(null);
                setMessage('Back to the built-in map.');
              }}
            >
              Reset
            </button>
          </div>
        </section>

        <footer className="footer">
          <button onClick={onExit}>Back to the game</button>
        </footer>
      </aside>
    </div>
  );
}

function EdgeTypeSelect({ value, onChange }: { value: MapEdge['type']; onChange: (t: MapEdge['type']) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as MapEdge['type'])}>
      {EDGE_TYPES.map((t) => (
        <option key={t} value={t}>
          {t === 'crossing' ? 'river crossing' : t}
        </option>
      ))}
    </select>
  );
}
