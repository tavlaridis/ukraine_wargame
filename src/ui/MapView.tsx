import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { COUNTRY_LABELS, GEOGRAPHY, OCCUPIED_DONBAS, RIVER_LABELS, SEA_LABELS } from '../data/geography';
import { MAP_HEIGHT, MAP_WIDTH, project } from '../data/projection';
import type { GameMap, MapNode, Side } from '../engine/types';
import { SIDE_COLOURS } from './Counter';
import { DonbasPlate, DonbasZone } from './Donbas';
import { ROAD_STYLE, roadShape } from './roads';
import { territoryField } from './territory';

// The board: background geography, roads and locations, with mouse-wheel zoom
// and drag-to-pan. Used by both the game and the map editor.

type Ring = [number, number][];

const toPath = (pts: Ring, close = true) =>
  pts
    .map(([lon, lat], i) => {
      const p = project(lon, lat);
      return `${i ? 'L' : 'M'}${p.x} ${p.y}`;
    })
    .join('') + (close ? 'Z' : '');

const ringsPath = (rings: Ring[], close = true) => rings.map((r) => toPath(r, close)).join(' ');

// Background paths never change, so build them once.
const BG = {
  ukraine: ringsPath(GEOGRAPHY.countries.UKR ?? []),
  crimea: ringsPath(GEOGRAPHY.crimea ?? []),
  neighbours: Object.entries(GEOGRAPHY.countries)
    .filter(([k]) => k !== 'UKR')
    .map(([, rings]) => ringsPath(rings))
    .join(' '),
  lakes: ringsPath(GEOGRAPHY.lakes),
  oblasts: ringsPath(GEOGRAPHY.oblasts, false),
  bigRivers: ringsPath([...(GEOGRAPHY.rivers.Dnipro ?? []), ...(GEOGRAPHY.rivers.Danube ?? [])], false),
  rivers: ringsPath(
    Object.entries(GEOGRAPHY.rivers)
      .filter(([k]) => k !== 'Dnipro' && k !== 'Danube')
      .flatMap(([, r]) => r),
    false,
  ),
  donbas: toPath(OCCUPIED_DONBAS),
};
const LAND_PATH = `${BG.ukraine} ${BG.crimea}`;

export { ROAD_STYLE as EDGE_STYLE };

interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FULL: View = { x: 0, y: 0, w: MAP_WIDTH, h: MAP_HEIGHT };

/**
 * How much of the map is drawn beyond each edge of the screen, as a fraction of
 * the screen's width/height. A pan or wheel-zoom moves the drawn board with a
 * CSS transform, so this margin is what slides into sight during the gesture
 * instead of empty background. A drag that runs past it redraws mid-gesture.
 */
const OVERSCAN = 0.5;

/** 0 = counters grow with the map, 1 = counters keep one size on screen. */
const COUNTER_ZOOM_DAMPING = 0.6;

/**
 * How much bigger (or smaller) than their map size counters are drawn, given
 * the zoom (`scale`, pixels per map unit). Counters follow the zoom, but more
 * gently than the map: zoomed out they stay big enough to read, zoomed in they
 * don't swallow the roads around them. At 1 pixel per map unit they are drawn
 * at their own size. Board layers pick it up from the --counter-k CSS variable
 * (see .zoom-scaled), which is updated live during a pan or zoom gesture.
 */
export function counterScale(scale: number): number {
  if (!(scale > 0)) return 1;
  return Math.min(Math.max(scale ** -COUNTER_ZOOM_DAMPING, 0.45), 1.35);
}

export interface MapViewProps {
  map: GameMap;
  /** Who holds each node; defaults to each node's starting owner. */
  control?: Record<string, Side>;
  selectedNode?: string | null;
  selectedEdge?: number | null;
  onNodeClick?: (id: string) => void;
  onNodeHover?: (id: string | null) => void;
  onEdgeClick?: (index: number) => void;
  onBackgroundClick?: (x: number, y: number) => void;
  /** When set, dragging a node moves it instead of panning. */
  onNodeMove?: (id: string, x: number, y: number) => void;
  /** Drawn above the locations (counters), below the click targets. */
  children?: ReactNode;
  /**
   * Animated marks drawn between the locations and the counters (target
   * highlights). They get a layer of their own, so animating them repaints
   * only a few circles, not the counters or the map.
   */
  underlay?: ReactNode;
  hideLabels?: boolean;
  /** Blown bridges, as "a|b" keys with the ids in sorted order. */
  blownBridges?: string[];
  /** Locations the viewer can't see (fog of war); their land is drawn darkened. */
  fogged?: Set<string>;
  /** HTML drawn over the map (tooltips); gets a map-to-screen converter that follows zoom and pan. */
  overlay?: (toScreen: (x: number, y: number) => ScreenPoint) => ReactNode;
}

export interface ScreenPoint {
  /** Pixels from the map area's top-left corner. */
  left: number;
  top: number;
  /** The map area's size in pixels. */
  width: number;
  height: number;
  /** Map units to pixels at the current zoom. */
  scale: number;
  /** How much counters are scaled up or down at this zoom (counterScale). */
  counterK: number;
}

function NodeMarker({ node, owner }: { node: MapNode; owner: Side }) {
  const isMajor = node.tags.includes('major_city');
  const isCity = node.tags.includes('city');
  const r = isMajor ? 12 : isCity ? 9 : 6;
  const foreign = node.tags.includes('foreign');
  return (
    <g>
      {isMajor && <circle cx={node.x} cy={node.y} r={r + 4} fill="none" stroke={SIDE_COLOURS[owner].fill} strokeWidth={1.5} />}
      <circle
        cx={node.x}
        cy={node.y}
        r={r}
        fill={foreign ? '#d7cfc0' : '#f7f0de'}
        stroke={SIDE_COLOURS[owner].fill}
        strokeWidth={isCity || isMajor ? 4 : 3}
      />
      {(node.tags.includes('supply_ru') || node.tags.includes('supply_ua')) && (
        <circle cx={node.x} cy={node.y} r={r + 7} fill="none" stroke="#555" strokeDasharray="2 3" />
      )}
      {node.tags.includes('airfield') && (
        <text x={node.x + r + 2} y={node.y - r} fontSize={11} fill="#444">
          ✈
        </text>
      )}
    </g>
  );
}

/** Objective icons printed in front of the location name. */
function ObjectiveIcons({ node }: { node: MapNode }) {
  return (
    <>
      {node.tags.includes('kyiv') && <tspan fill="#c62828">★ </tspan>}
      {node.tags.includes('port') && <tspan fill="#1565c0">⚓ </tspan>}
    </>
  );
}

export function MapView(props: MapViewProps) {
  const { map, control, selectedNode, selectedEdge, children, hideLabels } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  // `view` is what the SVG is drawn at. During a pan or zoom gesture the board
  // is moved with a cheap CSS transform instead (no re-layout or re-raster of
  // the whole map each frame), and the view is committed when the gesture ends.
  const [view, setViewState] = useState<View>(FULL);
  const committedRef = useRef(view);
  committedRef.current = view;
  /** The view on screen right now: the committed view, or where a gesture has taken it. */
  const liveRef = useRef(view);
  const layersRef = useRef<HTMLDivElement>(null);
  const wheelTimer = useRef<number | undefined>(undefined);
  const propsRef = useRef(props);
  propsRef.current = props;

  function setView(v: View) {
    window.clearTimeout(wheelTimer.current);
    liveRef.current = v;
    const el = layersRef.current;
    if (el) {
      el.style.transform = '';
      el.style.setProperty('--counter-k', String(counterScale(Math.min(el.clientWidth / v.w, el.clientHeight / v.h))));
    }
    setViewState(v);
  }

  /** Shows view `v` by transforming the already-drawn board, without re-rendering it. */
  function previewView(v: View) {
    liveRef.current = v;
    const el = layersRef.current;
    const c = committedRef.current;
    if (!el) return;
    const W = el.clientWidth;
    const H = el.clientHeight;
    const s = Math.min(W / c.w, H / c.h);
    const k = c.w / v.w;
    const ox = (W - c.w * s) / 2;
    const oy = (H - c.h * s) / 2;
    const tx = ox * (1 - k) + (c.x - v.x) * s * k;
    const ty = oy * (1 - k) + (c.y - v.y) * s * k;
    el.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`;
    el.style.setProperty('--counter-k', String(counterScale(s * k)));
  }

  const drag = useRef<{
    kind: 'pan' | 'node';
    node: string | null;
    edge: number | null;
    sx: number;
    sy: number;
    start: View;
    moved: boolean;
  } | null>(null);

  // The board's size on screen, so the overlay can be placed over map points.
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const measure = () => {
      const layers = layersRef.current!;
      setSize({ w: layers.clientWidth, h: layers.clientHeight });
      const l0 = liveRef.current;
      layers.style.setProperty('--counter-k', String(counterScale(Math.min(layers.clientWidth / l0.w, layers.clientHeight / l0.h))));
      // A new window shape can bring the map's edge into sight; pull the view back.
      const v = clampView(liveRef.current);
      const l = liveRef.current;
      if (v.x !== l.x || v.y !== l.y || v.w !== l.w) setView(v);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(layersRef.current!);
    return () => ro.disconnect();
  }, []);

  /** Map coordinates to pixels in the map area (matches preserveAspectRatio="xMidYMid meet"). */
  function toScreen(x: number, y: number): ScreenPoint {
    const scale = size.w && size.h ? Math.min(size.w / view.w, size.h / view.h) : 0;
    const ox = (size.w - view.w * scale) / 2;
    const oy = (size.h - view.h * scale) / 2;
    return {
      left: ox + (x - view.x) * scale,
      top: oy + (y - view.y) * scale,
      width: size.w,
      height: size.h,
      scale,
      counterK: counterScale(scale),
    };
  }

  /** Screen to map coordinates, through the view on screen right now. */
  function toSvg(clientX: number, clientY: number) {
    const el = layersRef.current!.parentElement!;
    const r = el.getBoundingClientRect();
    const v = liveRef.current;
    const s = Math.min(r.width / v.w, r.height / v.h) || 1;
    const ox = (r.width - v.w * s) / 2;
    const oy = (r.height - v.h * s) / 2;
    return { x: v.x + (clientX - r.left - ox) / s, y: v.y + (clientY - r.top - oy) / s };
  }

  /**
   * Keeps the view on the board: never zoomed out past the whole map, and never
   * panned so that anything beyond the map's edge comes into sight. The screen
   * shows more than the view box along one axis (preserveAspectRatio "meet"), so
   * the limits are worked out on the area actually on screen; along an axis
   * where the whole map already fits, the map is centred.
   */
  function clampView(v: View): View {
    const w = Math.min(Math.max(v.w, MAP_WIDTH / 8), MAP_WIDTH);
    const h = (w * MAP_HEIGHT) / MAP_WIDTH;
    const el = layersRef.current;
    const W = el?.clientWidth || w;
    const H = el?.clientHeight || h;
    const s = Math.min(W / w, H / h);
    const visW = W / s;
    const visH = H / s;
    const centre = (c: number, vis: number, size: number) =>
      vis >= size ? size / 2 : Math.min(Math.max(c, vis / 2), size - vis / 2);
    const cx = centre(v.x + v.w / 2, visW, MAP_WIDTH);
    const cy = centre(v.y + v.h / 2, visH, MAP_HEIGHT);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  function zoomed(v: View, factor: number, cx: number, cy: number): View {
    const w = Math.min(Math.max(v.w * factor, MAP_WIDTH / 8), MAP_WIDTH);
    const k = w / v.w;
    return clampView({ x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, w, h: v.h * k });
  }

  function zoomAt(factor: number, cx: number, cy: number) {
    setView(zoomed(liveRef.current, factor, cx, cy));
  }

  useEffect(() => {
    const el = layersRef.current!.parentElement!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toSvg(e.clientX, e.clientY);
      // Zoom the drawn board straight away; redraw it sharp once the wheel stops.
      previewView(zoomed(liveRef.current, e.deltaY > 0 ? 1.15 : 1 / 1.15, p.x, p.y));
      window.clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(() => setView(liveRef.current), 140);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.clearTimeout(wheelTimer.current);
    };
  }, []);

  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    const target = e.target as Element;
    const node = target.closest('[data-node]')?.getAttribute('data-node') ?? null;
    const edgeAttr = target.closest('[data-edge]')?.getAttribute('data-edge');
    drag.current = {
      kind: node && propsRef.current.onNodeMove ? 'node' : 'pan',
      node,
      edge: edgeAttr != null ? Number(edgeAttr) : null,
      sx: e.clientX,
      sy: e.clientY,
      start: liveRef.current,
      moved: false,
    };
    layersRef.current!.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    if (d.kind === 'node' && d.node) {
      const p = toSvg(e.clientX, e.clientY);
      propsRef.current.onNodeMove?.(d.node, Math.round(p.x), Math.round(p.y));
    } else {
      const el = layersRef.current!;
      const k = Math.max(d.start.w / el.clientWidth, d.start.h / el.clientHeight);
      const v = clampView({ ...d.start, x: d.start.x - dx * k, y: d.start.y - dy * k });
      previewView(v);
      // Nearly out of the drawn margin: redraw around the new view and carry on from here.
      const c = committedRef.current;
      const s = Math.min(el.clientWidth / c.w, el.clientHeight / c.h);
      if (Math.abs(v.x - c.x) * s > el.clientWidth * OVERSCAN * 0.8 || Math.abs(v.y - c.y) * s > el.clientHeight * OVERSCAN * 0.8) {
        // Synchronously, so no frame shows the old drawing without its transform.
        flushSync(() => setView(v));
        d.start = v;
        d.sx = e.clientX;
        d.sy = e.clientY;
      }
    }
  }

  function endDrag() {
    const d = drag.current;
    drag.current = null;
    if (d?.moved && d.kind === 'pan') setView(liveRef.current);
    return d;
  }

  function onPointerUp(e: React.PointerEvent) {
    const d = endDrag();
    if (!d || d.moved) return;
    const p = propsRef.current;
    if (d.node) p.onNodeClick?.(d.node);
    else if (d.edge != null && p.onEdgeClick) p.onEdgeClick(d.edge);
    else if (p.onBackgroundClick) {
      const pt = toSvg(e.clientX, e.clientY);
      p.onBackgroundClick(Math.round(pt.x), Math.round(pt.y));
    }
  }

  const zoomCentre = (f: number) => {
    const v = liveRef.current;
    zoomAt(f, v.x + v.w / 2, v.y + v.h / 2);
  };

  // The SVG layers reach OVERSCAN beyond each screen edge (see .board-overscan),
  // and their view box is widened to match so the map lines up with `view`.
  const viewBox = (() => {
    if (!size.w || !size.h) return `${view.x} ${view.y} ${view.w} ${view.h}`;
    const s = Math.min(size.w / view.w, size.h / view.h);
    const x0 = view.x - (size.w / s - view.w) / 2 - (size.w * OVERSCAN) / s;
    const y0 = view.y - (size.h / s - view.h) / 2 - (size.h * OVERSCAN) / s;
    return `${x0} ${y0} ${(size.w * (1 + 2 * OVERSCAN)) / s} ${(size.h * (1 + 2 * OVERSCAN)) / s}`;
  })();
  const overscanStyle = {
    left: `${-OVERSCAN * 100}%`,
    top: `${-OVERSCAN * 100}%`,
    width: `${(1 + 2 * OVERSCAN) * 100}%`,
    height: `${(1 + 2 * OVERSCAN) * 100}%`,
  } as const;
  const nodeMove = !!props.onNodeMove;
  // Click targets on top of everything. Built only when the map or selection
  // changes; the handlers read the latest props through propsRef.
  const hitTargets = useMemo(
    () =>
      map.nodes.map((n) => (
        <circle
          key={`hit-${n.id}`}
          cx={n.x}
          cy={n.y}
          r={22}
          fill="transparent"
          stroke={selectedNode === n.id ? '#111' : 'none'}
          strokeWidth={2}
          strokeDasharray="4 3"
          style={{ cursor: nodeMove ? 'move' : 'pointer' }}
          onMouseEnter={() => propsRef.current.onNodeHover?.(n.id)}
          onMouseLeave={() => propsRef.current.onNodeHover?.(null)}
          data-node={n.id}
          pointerEvents="all"
        >
          <title>{n.name}</title>
        </circle>
      )),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [map.nodes, selectedNode, nodeMove],
  );

  return (
    <div className="mapview">
      <div
        ref={layersRef}
        className="map-layers"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endDrag}
      >
        <svg ref={svgRef} className="board" style={overscanStyle} viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
          <BoardBase
            map={map}
            control={control}
            selectedEdge={selectedEdge}
            hideLabels={hideLabels}
            blownBridges={props.blownBridges}
            fogged={props.fogged}
            edgesClickable={!!props.onEdgeClick}
          />
        </svg>
        {/* Highlights, counters and animations get layers of their own, so they
            repaint without redrawing the whole map underneath. */}
        {props.underlay && (
          <svg className="board board-top" style={overscanStyle} viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
            {props.underlay}
          </svg>
        )}
        <svg className="board board-top" style={overscanStyle} viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
          {children}
          {hitTargets}
        </svg>
        {props.overlay && size.w > 0 && props.overlay(toScreen)}
      </div>
      <div className="zoom">
        <button onClick={() => zoomCentre(1 / 1.4)} title="Zoom in">
          +
        </button>
        <button onClick={() => zoomCentre(1.4)} title="Zoom out">
          −
        </button>
        <button onClick={() => setView(clampView(FULL))} title="Show the whole map">
          ⤢
        </button>
      </div>
    </div>
  );
}

/** Draw order: minor tracks under roads under highways, so bigger roads run over smaller ones at junctions. */
const ROAD_ORDER: GameMap['edges'][number]['type'][] = ['minor', 'road', 'crossing', 'highway'];

/**
 * Roads, drawn like a road atlas: each tier's dark edge first, then its
 * fill, so roads of one kind merge cleanly where they meet at a location.
 */
function Roads({
  map,
  nodeById,
  selectedEdge,
  blownBridges,
  edgesClickable,
}: {
  map: GameMap;
  nodeById: Map<string, MapNode>;
  selectedEdge?: number | null;
  blownBridges?: string[];
  edgesClickable: boolean;
}) {
  const shapes = useMemo(
    () =>
      map.edges.map((e) => {
        const a = nodeById.get(e.a);
        const b = nodeById.get(e.b);
        return a && b ? roadShape(a, b, e.type) : null;
      }),
    [map.edges, nodeById],
  );
  const ofType = (t: string) => map.edges.map((e, i) => [e, i] as const).filter(([e, i]) => e.type === t && shapes[i]);
  const sel = selectedEdge != null ? shapes[selectedEdge] : null;

  return (
    <g className="roads" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {sel && <path d={sel.d} stroke="#ef6c00" strokeWidth={14} opacity={0.7} />}
      {ROAD_ORDER.map((t) => {
        const s = ROAD_STYLE[t];
        const list = ofType(t);
        return (
          <g key={t}>
            {s.casing && list.map(([, i]) => <path key={`c${i}`} d={shapes[i]!.d} stroke={s.casing} strokeWidth={s.casingWidth} />)}
            {list.map(([, i]) => (
              <path key={`f${i}`} d={shapes[i]!.d} stroke={s.fill} strokeWidth={s.width} strokeDasharray={s.dash} />
            ))}
            {s.centre && list.map(([, i]) => <path key={`m${i}`} d={shapes[i]!.d} stroke={s.centre} strokeWidth={1} strokeDasharray="7 6" />)}
          </g>
        );
      })}
      {map.edges.map((e, i) => {
        const shape = shapes[i];
        if (e.type !== 'crossing' || !shape) return null;
        const { x: mx, y: my } = shape.mid;
        return blownBridges?.includes(e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`) ? (
          <g key={`br${i}`}>
            <title>Bridge blown</title>
            <circle cx={mx} cy={my} r={8} fill="#fff3e0" stroke="#b71c1c" strokeWidth={1.5} />
            <path d={`M${mx - 5} ${my - 5}L${mx + 5} ${my + 5}M${mx - 5} ${my + 5}L${mx + 5} ${my - 5}`} stroke="#b71c1c" strokeWidth={2.5} />
          </g>
        ) : (
          <rect key={`br${i}`} x={mx - 5} y={my - 5} width={10} height={10} fill="#6fa3c4" stroke="#2c5d7c" transform={`rotate(45 ${mx} ${my})`} />
        );
      })}
      {edgesClickable &&
        shapes.map((shape, i) =>
          shape ? <path key={`h${i}`} d={shape.d} stroke="transparent" strokeWidth={12} data-edge={i} style={{ cursor: 'pointer' }} /> : null,
        )}
    </g>
  );
}

interface BoardBaseProps {
  map: GameMap;
  control?: Record<string, Side>;
  selectedEdge?: number | null;
  hideLabels?: boolean;
  blownBridges?: string[];
  fogged?: Set<string>;
  edgesClickable: boolean;
}

/**
 * Everything under the counters: geography, territory, fog, roads and
 * locations. Memoised, so hovering, selecting and panning don't rebuild it.
 */
const BoardBase = memo(function BoardBase({ map, control, selectedEdge, hideLabels, blownBridges, fogged, edgesClickable }: BoardBaseProps) {
  const nodeById = useMemo(() => new Map(map.nodes.map((n) => [n.id, n])), [map.nodes]);
  const owner = (n: MapNode): Side => control?.[n.id] ?? n.owner;

  // Russian-held land is tinted, fogged land darkened, both as smooth regions around their locations.
  const field = useMemo(() => territoryField(map.nodes), [map.nodes]);
  const russianKey = map.nodes.filter((n) => owner(n) === 'RU').map((n) => n.id).join(',');
  const russianLand = useMemo(() => {
    const held = new Set(russianKey.split(','));
    return field((n) => held.has(n.id));
  }, [field, russianKey]);
  const fogLand = useMemo(() => (fogged && fogged.size ? field((n) => fogged.has(n.id)) : ''), [field, fogged]);

  return (
    <>
    <defs>
      <pattern id="sea" width="14" height="14" patternUnits="userSpaceOnUse">
        <rect width="14" height="14" fill="#b9d3e0" />
        <path d="M0 7 q3.5 -3 7 0 t7 0" fill="none" stroke="#a7c5d5" />
      </pattern>
      <clipPath id="board-edge">
        <rect width={MAP_WIDTH} height={MAP_HEIGHT} />
      </clipPath>
      <clipPath id="land">
        <path d={LAND_PATH} />
      </clipPath>
      <pattern id="fog" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <rect width="12" height="12" fill="#2b3036" />
        <line x1="0" y1="0" x2="0" y2="12" stroke="#6b737c" strokeWidth="2.5" />
      </pattern>
      <filter id="territory-soft" x="-5%" y="-5%" width="110%" height="110%">
        <feGaussianBlur stdDeviation="3" />
      </filter>
      <filter id="fog-soft" x="-5%" y="-5%" width="110%" height="110%">
        <feGaussianBlur stdDeviation="7" />
      </filter>
      <pattern id="occupied" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="9" height="9" fill="none" />
        <line x1="0" y1="0" x2="0" y2="9" stroke="#9e3b2f" strokeWidth="2" opacity="0.35" />
      </pattern>
    </defs>
    {/* The board ends at the map's edge: geography beyond it is cut off and a frame drawn round it. */}
    <g clipPath="url(#board-edge)">
    <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="url(#sea)" />
    {/* Neighbouring countries sit outside the war: greyed out as if under fog,
        with crisp borders so the frontier itself stays easy to read. */}
    <path d={BG.neighbours} fill="#a9acae" />
    <path d={BG.neighbours} fill="url(#fog)" opacity={0.22} />
    <path d={BG.neighbours} fill="none" stroke="#3e4348" strokeWidth={2.5} strokeLinejoin="round" />
    <path d={BG.ukraine} fill="#ece2c6" stroke="#6d5d3d" strokeWidth={2.5} />
    <path d={BG.crimea} fill="#ece2c6" stroke="#6d5d3d" strokeWidth={2.5} />
    {russianLand && (
      <g clipPath="url(#land)" pointerEvents="none" className="territory-layer">
        <path d={russianLand} fill={SIDE_COLOURS.RU.fill} fillRule="evenodd" opacity={0.3} filter="url(#territory-soft)" />
        <path d={russianLand} fill="none" stroke={SIDE_COLOURS.RU.fill} strokeWidth={2} opacity={0.55} strokeLinejoin="round" />
      </g>
    )}
    <path d={BG.crimea} fill="url(#occupied)" />
    <path d={BG.donbas} fill="url(#occupied)" stroke="#9e3b2f" strokeWidth={1.5} strokeDasharray="6 4" opacity={0.9} />
    <path d={BG.oblasts} fill="none" stroke="#b4a582" strokeWidth={1} strokeDasharray="4 3" />
    <path d={BG.rivers} fill="none" stroke="#7fb0cc" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    <path d={BG.bigRivers} fill="none" stroke="#6fa3c4" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
    <path d={BG.lakes} fill="#8fbcd6" stroke="#6fa3c4" strokeWidth={1} />
    {COUNTRY_LABELS.map((l) => {
      const p = project(l.lon, l.lat);
      return (
        <text
          key={`${l.name}${l.lon}`}
          x={p.x}
          y={p.y}
          className={l.region ? 'region-label' : 'country-label'}
          textAnchor="middle"
          dominantBaseline="middle"
        >
          {l.name}
        </text>
      );
    })}
    {SEA_LABELS.map((l) => {
      const p = project(l.lon, l.lat);
      return (
        <text key={l.name} x={p.x} y={p.y} className="sea-label" textAnchor="middle">
          {l.name}
        </text>
      );
    })}
    {RIVER_LABELS.map((l) => {
      const p = project(l.lon, l.lat);
      return (
        <text key={`${l.name}${l.lon}`} x={p.x} y={p.y} className="river-label" transform={`rotate(${l.rotate ?? 0} ${p.x} ${p.y})`}>
          {l.name}
        </text>
      );
    })}
    <text x={24} y={44} className="map-title">
      FOURTEEN DAYS · UKRAINE 2022
    </text>

    <DonbasZone map={map} />

    <Roads map={map} nodeById={nodeById} selectedEdge={selectedEdge} blownBridges={blownBridges} edgesClickable={edgesClickable} />

    {fogLand && (
      <g clipPath="url(#land)" pointerEvents="none" className="fog-layer">
        <path d={fogLand} fill="url(#fog)" fillRule="evenodd" opacity={0.36} filter="url(#fog-soft)" />
      </g>
    )}

    </g>
    <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="none" stroke="#1d2125" strokeWidth={6} pointerEvents="none" />

    {map.nodes.map((n) => (
      <NodeMarker key={n.id} node={n} owner={owner(n)} />
    ))}

    {!hideLabels &&
      map.nodes.map((n) =>
        n.tags.includes('donbas') ? (
          <DonbasPlate key={`lbl-${n.id}`} node={n} holder={owner(n)} />
        ) : (
          <text key={`lbl-${n.id}`} x={n.x} y={n.y + 29} className="node-label" textAnchor="middle">
            <ObjectiveIcons node={n} />
            {n.name}
          </text>
        ),
      )}
    </>
  );
});
