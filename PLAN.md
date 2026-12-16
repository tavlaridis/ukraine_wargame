# Ukraine 2022 wargame: build plan

A two-player operational wargame covering the opening weeks of the 2022 invasion
(24 Feb → early April). It is inspired by the *style* of Slitherine's *Battle of the
Bulge*: a small number of simple, chunky units with distinctive names and insignia,
a point-to-point road map, supply that matters, and an attacker racing the clock.
All rules, art and data here are our own.

## 1. Victory conditions

| Side | Wins if… |
|------|----------|
| **Russia** | At any end-of-turn check it controls **all of Donetsk and Luhansk objectives** **AND** either **(a) Kyiv** or **(b) every Ukrainian coastal port** (the coastline is cut). Achieving this ends the game immediately (sudden death). |
| **Ukraine** | Russia has not met the condition when the last turn ends. |

- **Kyiv** = the Kyiv city node(s). Russia must occupy them, not merely surround them.
- **Coastline cut** = Russia controls every node tagged `port`: Izmail, Odesa, Mykolaiv, Kherson, Berdiansk, Mariupol (Odesa is the hard one, which is the point).
- **Donetsk/Luhansk** = a set of objective nodes in each oblast (e.g. Kramatorsk, Sloviansk, Sievierodonetsk, Lysychansk, Mariupol). Russia starts holding the 2014 separatist areas.
- Optional later: a **points tiebreak** (cities held, units destroyed) so a narrow Ukrainian survival and a rout read differently.

## 2. Tech stack (recommendation)

**TypeScript + Vite, rendered in the browser with SVG, no backend for the MVP.**

- **Game engine** (`src/engine/`): pure TypeScript, no UI. State in, action in, new state out. A seeded RNG keeps every game replayable and makes later online play and undo trivial.
- **UI** (`src/ui/`): React + SVG map. SVG makes nodes, roads and unit counters clickable and zoomable without a game engine.
- **Data** (`src/data/`): map nodes/edges, units and setup as JSON, so balance tweaks need no code.
- **Multiplayer**: MVP is **hot-seat** (two people, one screen) with save/load to a file. Online play comes later by sending the same actions over a small WebSocket server (or a hosted realtime DB), since the engine is already action-based.
- **Tests**: Vitest on the engine (combat odds, supply tracing, victory checks).
- **Hosting**: GitHub Pages, free and deploys from this repo.

Why not Unity/Godot: the game is a map, counters and menus. A web build is faster to make, needs no install, and is easiest to share with a friend.

## 3. Map

A **point-to-point network**, not hexes: ~70–90 nodes (cities, towns, key crossings) joined by road/rail edges, drawn over a stylised outline of Ukraine, Belarus and Crimea.

- **Node tags**: `city` (defence bonus), `major_city` (Kyiv, Kharkiv, Odesa: big bonus, slow to take), `port`, `objective`, `supply_source`, oblast.
- **Edge types**: `highway` (fast), `road`, `minor` (slow, closed in mud), `river_crossing` (attack penalty; Dnipro bridges can be blown).
- **Axes to model**: Belarus → Chernobyl/Hostomel → Kyiv west bank; Chernihiv/Sumy → Kyiv east bank; Belgorod → Kharkiv → Izium; Donbas front; Crimea → Kherson → Mykolaiv → Odesa and Crimea → Melitopol → Mariupol.
- Build pipeline: hand-place nodes in a JSON file over a traced map image, with a tiny in-browser editor mode for dragging nodes (milestone 2).

## 4. Core mechanics

Kept deliberately simple: each rule should fit in one sentence on screen.

**Turns.** One turn = 2 days, ~22 turns (24 Feb → ~8 Apr). Each turn: Russian phase, then Ukrainian phase. Each phase: *Supply check → Reinforcements → Move → Combat → Victory check*.

**Units.** Each counter has: name, insignia, type (armour, mech, motor rifle, airborne, marines, territorial defence, artillery), **strength steps (1–4)**, **movement points**, and **readiness** (fresh / tired). Losses remove steps; 0 steps = destroyed. Max 3 units per node.

**Movement.** Spend MP along edges (highway 1, road 2, minor 3, crossing +1). Entering an enemy-adjacent node stops movement (zone of control). **Mud** turns (random from ~turn 8) make `minor` edges impassable for heavy units.

**Combat.** Attacker picks a target node and any adjacent units to join. Compare total attack vs defence (× terrain: city ×1.5, major city ×2, river crossing ×1.5) → odds column → one d6 on a small results table giving step losses for each side and defender retreat. Artillery adds support but cannot take ground. Attacking makes units *tired* (halved attack next turn unless they rest).

**Supply (the heart of 2022).** A unit is in supply if it can trace a path of friendly or empty nodes to a supply source within N edges (Russia: border nodes in Russia, Belarus and Crimea; Ukraine: any friendly major city or the western map edge). Out of supply: can't attack, loses a step after 2 turns. Russia also has a per-turn **Logistics pool** that units must spend to attack far from the border, so long thrusts stall unless the player pauses to build up, like the Kyiv convoy.

**Asymmetry.**
- Russia: strong opening (first two turns no fog and bonus MP), airborne drop on Hostomel on turn 1, more armour, a fixed reinforcement schedule.
- Ukraine: fewer heavy units at start but **mobilisation**: each turn gains Territorial Defence units in held cities, and can blow up bridges. Defence bonus in cities makes Kyiv, Kharkiv, Chernihiv and Mykolaiv tough nuts.

**Fog of war** (milestone 3): you see enemy units adjacent to yours; others show only as "unknown unit" markers.

## 5. Unit roster (starting draft)

Historical formation names with our own insignia (NATO-style type symbol + a simple badge). Russian units are armies/divisions, Ukrainian units brigades, so counts roughly balance. The order of battle needs a research pass before it is final.

**Russia**
| Unit | Type | Axis |
|---|---|---|
| 1st Guards Tank Army (4th "Kantemirovskaya" Tank Div, 2nd "Tamanskaya" MR Div) | armour / mech | Sumy → Kyiv east |
| 41st Combined Arms Army | mech | Chernihiv |
| 35th & 36th Combined Arms Armies | mech | Belarus → Kyiv west |
| 5th & 29th Combined Arms Armies | motor rifle | Belarus → Kyiv |
| 76th Guards Air Assault Div, 98th & 106th Guards Airborne Divs | airborne | Hostomel / Kyiv west |
| 20th Combined Arms Army (3rd & 144th MR Divs) | mech | Kharkiv → Izium |
| 6th Combined Arms Army | mech | Kharkiv |
| 58th Combined Arms Army (19th, 42nd MR Divs) | mech | Crimea → Melitopol / Mariupol |
| 49th CAA, 22nd Army Corps, 7th Guards Mountain Air Assault Div | mech / airborne | Crimea → Kherson → Mykolaiv |
| 8th CAA, 150th MR Div | mech | Donbas / Mariupol |
| 1st & 2nd Army Corps (DPR/LPR) | motor rifle | Donbas |
| Rosgvardia / Kadyrovite units | light | rear security, urban assault |

**Ukraine**
| Unit | Type | Area |
|---|---|---|
| 72nd Mechanized Bde "Black Zaporozhians" | mech | Kyiv |
| 1st Tank Bde "Siverska" | armour | Chernihiv |
| 58th Motorized Bde | motor | Chernihiv / Sumy |
| 92nd & 93rd Mechanized Bdes ("Kholodnyi Yar") | mech | Kharkiv / Okhtyrka |
| 36th Marine Bde, Azov Regiment | marines / NG | Mariupol |
| 53rd, 54th, 24th, 28th, 30th Mech Bdes | mech | Donbas line |
| 59th Motorized Bde | motor | Kherson axis |
| 79th Air Assault Bde | air assault | Mykolaiv |
| 80th, 95th Air Assault, 25th Airborne Bdes | air assault | mobile reserve |
| 4th & 17th Tank Bdes | armour | reserve / Kryvyi Rih |
| 4th Rapid Reaction Bde (National Guard), 3rd Special Purpose Regt | light / elite | Kyiv |
| Territorial Defence Brigades | light | spawn in cities |

Tone: units and places are real, so the game presents the history straight with no celebratory flavour for war crimes or civilian harm; it stays at the operational level.

## 6. Milestones

1. **MVP: playable skeleton (hot-seat).** Vite/TS/React scaffold, engine with state + actions, ~30-node test map, 8–10 units a side, move + combat + simple supply + victory check, end-turn button. *Goal: two people can finish a game.*
2. **Real map & full roster.** Full node graph of Ukraine with editor mode, complete OOB and setup, reinforcement schedule, unit insignia, save/load, rules page.
3. **Depth.** Logistics pool, mud, bridge demolition, fog of war, readiness, combat odds preview, turn log/replay.
4. **Online play.** Small WebSocket server (or hosted realtime DB) relaying actions, game lobby by code, reconnect.
5. **Polish & balance.** Playtesting, tuning so either side can win, sound, animations, tutorial. *Optional:* a simple AI opponent.

## 7. Decisions needed from Angelo

1. **Stack:** web (TypeScript + React + SVG) as recommended, or something else?
2. **Multiplayer:** hot-seat first with online later (recommended), or online from day one?
3. **Clock:** ~22 turns of 2 days ending early April, or a longer campaign?
4. **Names:** real unit names (as above) or fictionalised ones?
