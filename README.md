# Fourteen Days: Ukraine 2022

An operational wargame of the opening fortnight of the 2022 invasion of Ukraine,
in the style of *Battle of the Bulge*: simple chunky units with real formation
names and insignia, a point-to-point road map, and an attacker racing the clock.
Play against the computer (as either side) or with two players on one screen.

![Day 1: the 47th Guards Tank Division, 6th Combined Arms Army and 11th Army Corps selected at Belgorod (units and orders in the box on the right, move costs on the green targets), the odds of an attack on Kharkiv shown, and tomorrow's Ukrainian reinforcements along the bottom](docs/screenshot.png)

## How to win

The game lasts 14 days, one turn per day, from 24 February to 9 March 2022.

| Side | Wins if… |
|---|---|
| **Russia** | At any dusk it holds **all eight Donetsk and Luhansk objectives** (Starobilsk, Sievierodonetsk, Lysychansk, Popasna, Bakhmut, Sloviansk, Kramatorsk, Kostiantynivka) **and** either **Kyiv** or **every Ukrainian port** (the coastline is cut). The game ends at once. |
| **Ukraine** | Russia has not done that by the end of day 14. Like the Allies in the Ardennes, Ukraine wins by holding on. |

Russia starts with the bigger, organised army, the initiative and an opening strike (extra actions on day 1). Ukraine starts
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
  The side holding the initiative can also spend it, one step at a time, to
  push an attack (+1 column) or seize the moment (two actions in a row); each
  step spent costs an action tomorrow.
  The bar beside the date shows the hour as the day runs from dawn to
  dusk.
- The map fills the screen. The day and date sit in the **top-left corner**;
  everything else floats over the map in boxes. On the left: the weather card
  (today's effects and tomorrow's odds), the turn box (initiative, actions,
  Logistics, Western support, **Pass** and **Undo**) and the objectives. On the right: the menu,
  the selected location and the war diary. Along the bottom, the
  reinforcement panel lists every formation arriving tomorrow, grouped by
  where it arrives; hover a place name to find it on the map. The small round
  button on a box's corner folds it away; the game remembers which boxes you
  folded.
- Each unit is a counter: its insignia and attack over defence on the left, the
  NATO symbol in the middle and a green, orange or red strength bar beneath.
  Hover a stack to see its units as cards with full names, movement points and
  status (dug in, encircled).
- Click a location to open it in a **box on the right**: every unit there with its
  strength and supply, and the orders for them. Untick any unit you want to
  leave behind. Click the location again, or empty map, to close it. Hovering a
  location shows a short summary.
- **Green** locations are move destinations, each marked with its cost in
  movement points. Hover one to see the route and what each road costs
  (highway 1, road 2, track or river crossing 3). **Red** locations are attack
  targets: hover one to see the odds and the six possible die results. Battles
  play out roll by roll on a battle screen.
- A stack can split: move part of it, then send the rest somewhere else in the
  same action, or press **Done, the rest stay**.
- A stack that moves next to the enemy can attack at once, and your idle units
  already on that location can join the attack.
- Orders: **Dig in** (free; dug in from dusk the next day if the units stay
  put; moving out again costs 1 MP), **Retreat** one road (costs an action), air assault, and blowing or
  bridging rivers. Any unit leaving a location next to the enemy draws a free
  hit from each enemy location next door.
- Scroll to zoom and drag to pan; the view stops at the edge of the map.
  Counters grow a little as you zoom out so they stay readable. **Rules & units** explains every rule and
  lists both orders of battle.
- The game autosaves in the browser. **Save to file** and **Load file** keep a
  game to continue elsewhere.

## Features

- **Full map of Ukraine:** 198 towns and cities at their real positions, joined by highways, roads and tracks,
  drawn as winding atlas-style roads, with rivers, bridges, coastline and
  oblast borders. Russian-held land is shaded red, with a smooth front line;
  neighbouring countries are greyed out and labelled.
- **Real orders of battle:** about 50 formations at the start, each with its own
  name and insignia, plus a scheduled stream of Ukrainian reinforcements and a
  Territorial Defence brigade each dawn. A panel along the bottom of the map
  shows all of tomorrow's arrivals, grouped by arrival point.
- **Bulge-style systems:** weather, an initiative track that drifts towards
  Ukraine (and can be spent on a stronger attack or a double action), a Russian Logistics pool, supply lines, encirclement and sieges
  (an encircled city supplies only its own garrison), air assaults onto
  airfields, bridge demolition and pontoon repair, dug-in defenders, and free
  hits on units pulling out of contact.
- **Western support:** a track that falls when Ukraine loses cities outside the
  Donbas and recovers on days when it loses none. It sets how much aid arrives,
  whether new brigades come at full strength and, at its lowest, whether
  Territorial Defence still forms, so packing everything into Kyiv has a price.
- **Weather you can see:** a weather card with today's effects and tomorrow's
  odds, a badge and tint on the map, and a time-of-day bar.
- **Events:** historical moments (Snake Island, the Irpin dam, the 64 km
  convoy, Javelins arriving) and random fortunes of war (Bayraktar strikes,
  fuel shortages, partisans, jamming) pop up at dawn and sway the battle. Two
  are decisions for a side. Can be switched off for a new game.
- **Battle screen:** every battle plays out roll by roll and waits for you to
  continue. Above the dice, the units fight it out in 3D: one tank, carrier or
  squad for each step, on ground that follows the place and the weather. Without
  3D support in the browser, the rest of the screen works as before.
- **Fog of war:** enemy-held country out of sight is darkened and enemy stacks
  show as **?** until your units are close. Your own territory is never fogged.
- **Score and end-of-game report:** both sides are scored, the result is rated
  (marginal, plain or decisive), and charts show how the war went day by day,
  with the key moments and the formations that did the most damage.
- **Computer opponent** for either side, with three difficulty levels.
- **Floating boxes** over a full-screen map: game state on the left; the
  menu, selected location's units and orders, and the war diary on the right,
  with a short hover summary on the map. Any box can be folded away. The
  interface is styled like the counters: inked frames, hard shadows and
  stencil type.
- **Undo** for your own moves until the enemy acts (never for attacks).
- **War diary and replay** of the whole game.
- **Sound and animations** (synthesised in the browser; animations respect
  "reduce motion").
- **Map editor** for changing locations and roads.

See [PLAN.md](PLAN.md) for the full design, the balance notes and the milestones,
and [docs/balance-2026-12-19.md](docs/balance-2026-12-19.md) for the latest
bot-vs-bot balance report. The target is for Russia to win a little under half
of computer-vs-computer games. It currently wins about a third of them
(see PLAN.md, 22 Dec 2026).

## Editing the map

Click **Map editor**. Drag locations, click one to rename it or change its tags and
links, click a road to change its type, or use **Add location** and **Link /
unlink**. The draft is kept in your browser. When it looks right, **Download
map.json** and replace `src/data/map.json` with it (one location or link per line,
so the diff is readable). The editor warns about anything that would break the
scenario, such as removing a location where units start.

## Develop

```bash
npm test         # tests (Vitest), including full bot-vs-bot games
npm run build    # type-check and build to dist/
BALANCE_REPORT=/tmp/balance.txt npx vitest run src/engine/balance.test.ts
```

- `src/engine/` – pure rules engine (state + action → new state, seeded RNG). No UI code.
  - `rules.ts` holds the tunable numbers (combat table, weather, supply range).
  - `bot.ts` is the computer opponent (and the bot-vs-bot balance player); difficulty styles live at its end.
  - `testing/holdWest.ts` is a test-only Ukraine that masses west of Kyiv, to check the computer's Russia against.
  - `events.ts` holds the historical and random events; `report.ts` scores the game for the end report.
- `src/data/` – game data:
  - `map.json` – locations (with board x/y, tags and starting owner) and links.
  - `units.ts` – order of battle, insignia, reinforcement schedule and Territorial Defence list.
  - `geography.json` – background coastlines, rivers, reservoirs and oblast borders,
    simplified from [Natural Earth](https://www.naturalearthdata.com/) (public domain).
- `src/battle3d/` – the 3D battlefield on the battle screen (three.js, loaded separately from the rest).
  - `kit/` – shapes, textures, baked shading and weathering, copied from the
    Enemy Action: Ardennes game with small changes.
  - `models/` – the vehicles and soldiers built with it; `forUnit.ts` picks what each type of unit shows.
  - `battlefield.ts` lays out and animates a battle; `terrain.ts` and `effects.ts` draw the ground, smoke and fire.
- `src/ui/` – React + SVG board (`MapView` handles zoom/pan, the map edge and
  counter scaling), counters (`Counter.tsx`), floating boxes
  (`FloatBox.tsx`), battle screen, event popups, end report, weather, time-of-day bar,
  reinforcement panel (`ReinforcementTicker.tsx`), tutorial, rules page and map
  editor.
  - `theme.css` (loaded after `style.css`) is the bold look; new UI should use
    its CSS variables (`--ink`, `--paper`, `--stencil`, `--cond`, `--hard`).
