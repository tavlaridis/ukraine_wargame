# Fourteen Days: Ukraine 2022

An operational wargame of the opening fortnight of the 2022 invasion of Ukraine,
in the style of *Battle of the Bulge*: simple chunky units with real formation
names and insignia, a point-to-point road map, and an attacker racing the clock.
Play against the computer (as either side) or with two players on one screen.

![Day 1: the 47th Guards Tank Division, 6th Combined Arms Army and 11th Army Corps selected at Belgorod (unit tooltip on the map), with the odds of an attack on Kharkiv shown](docs/screenshot.png)

## How to win

The game lasts 14 days, one turn per day, from 24 February to 9 March 2022.

| Side | Wins if… |
|---|---|
| **Russia** | At any dusk it holds **all six Donetsk and Luhansk objectives** (Starobilsk, Sievierodonetsk, Lysychansk, Sloviansk, Kramatorsk, Bakhmut) **and** either **Kyiv** or **every Ukrainian port** (the coastline is cut). The game ends at once. |
| **Ukraine** | Russia has not done that by the end of day 14. Like the Allies in the Ardennes, Ukraine wins by holding on. |

Russia starts with the bigger, organised army and the initiative. Ukraine starts
thin and surprised, and its brigades arrive day by day. Russia has to break
through before those reinforcements and the shift in initiative turn the war
into an attrition battle it cannot win in two weeks.

## Run it

You need a current [Node.js](https://nodejs.org/) LTS release.

```bash
npm install
npm run dev      # open the printed localhost URL
```

`npm run build` makes a static site in `dist/` that you can host anywhere.

## How to play

- On the first visit a welcome screen offers the **Tutorial**, a guided first
  game as Russia against an easy computer. **New game** lets you pick Human vs
  computer (the default, either side) or two players on one screen, and the
  computer's difficulty (easy, normal, hard).
- Each day starts with weather and initiative, which set how many actions each
  side gets. Sides alternate actions; the side with the initiative goes first.
- The left panel shows the day, date, weather, initiative, actions and
  objectives. Click a location to open it in the right panel: every unit there
  with its strength, and the orders for them (group, dig in, retreat, air
  assault, bridges). Untick any unit you want to leave behind. Click the
  location again, or empty map, to close it. Hovering a location shows a short
  summary. **Green** locations are move destinations and **red** ones are attack
  targets. Hover a red one to see the odds and the six possible die results.
- Scroll to zoom and drag to pan. **Rules & units** explains every rule and
  lists both orders of battle.
- The game autosaves in the browser. **Save to file** and **Load file** keep a
  game to continue elsewhere.

## Features

- **Full map of Ukraine:** 103 locations joined by main and minor roads, with
  rivers, bridges, coastline and oblast borders.
- **Real orders of battle:** about 50 formations at the start, each with its own
  name and insignia, plus a scheduled stream of Ukrainian reinforcements and a
  Territorial Defence brigade each dawn. A ticker along the bottom of the map
  shows tomorrow's arrivals; hover a place name to find it on the map.
- **Bulge-style systems:** weather, an initiative track that drifts towards
  Ukraine, a Russian Logistics pool, supply lines, encirclement and sieges,
  air assaults onto airfields, bridge demolition and pontoon repair, and
  dug-in defenders.
- **Fog of war:** you see enemy stacks, but only learn who is in them when your
  units are close.
- **Computer opponent** for either side, with three difficulty levels.
- **Two side panels:** game state on the left, the selected location's units and
  orders on the right, with a short hover summary on the map.
- **Undo** for your own moves until the enemy acts (never for attacks).
- **War diary and replay** of the whole game.
- **Sound and animations** (synthesised in the browser; animations respect
  "reduce motion").
- **Map editor** for changing locations and roads.

See [PLAN.md](PLAN.md) for the full design, the balance notes and the milestones.

## Editing the map

Click **Map editor**. Drag locations, click one to rename it or change its tags and
links, click a road to change its type, or use **Add location** and **Link /
unlink**. The draft is kept in your browser. When it looks right, **Download
map.json** and replace `src/data/map.json` with it (one location or link per line,
so the diff is readable). The editor warns about anything that would break the
scenario, such as removing a location where units start.

## Develop

```bash
npm test         # engine tests (Vitest), including full bot-vs-bot games
npm run build    # type-check and build to dist/
BALANCE_REPORT=/tmp/balance.txt npx vitest run src/engine/balance.test.ts
```

- `src/engine/` – pure rules engine (state + action → new state, seeded RNG). No UI code.
  - `rules.ts` holds the tunable numbers (combat table, weather, supply range).
  - `bot.ts` is the computer opponent (and the bot-vs-bot balance player); difficulty styles live at its end.
- `src/data/` – game data:
  - `map.json` – locations (with board x/y, tags and starting owner) and links.
  - `units.ts` – order of battle, insignia, reinforcement schedule and Territorial Defence list.
  - `geography.json` – background coastlines, rivers, reservoirs and oblast borders,
    simplified from [Natural Earth](https://www.naturalearthdata.com/) (public domain).
- `src/ui/` – React + SVG board (`MapView` handles zoom/pan), side panel, rules page and map editor.
