# Fourteen Days: Ukraine 2022

A two-player, hot-seat operational wargame of the opening of the 2022 invasion,
in the style of *Battle of the Bulge*: simple chunky units, a point-to-point road
map, and an attacker racing the clock. Russia has 14 days (24 Feb – 9 Mar) to take
the Donbas **and** either Kyiv or every Ukrainian port. Ukraine wins by holding on.

See [PLAN.md](PLAN.md) for the full design and milestones. All planned milestones
are done: the full map of Ukraine and order of battle, logistics, fog of war and
replays, a computer opponent for either side with three difficulty levels,
hot-seat play for two on one screen, sound, animations and a guided tutorial.

## Play

```bash
npm install
npm run dev      # open the printed localhost URL
```

New players get a welcome screen offering the **Tutorial**, a guided first game.
Click a location with your units to select them (untick any you want to leave
behind). Green locations are move destinations, red ones are attack targets;
hover a red one to see the odds. Scroll to zoom and drag to pan. **Rules & units**
explains everything and lists both orders of battle. The game autosaves in the
browser; **Save to file** / **Load file** keep a game to continue elsewhere.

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
