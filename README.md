# Fourteen Days: Ukraine 2022

A two-player, hot-seat operational wargame of the opening of the 2022 invasion,
in the style of *Battle of the Bulge*: simple chunky units, a point-to-point road
map, and an attacker racing the clock. Russia has 14 days (24 Feb – 9 Mar) to take
the Donbas **and** either Kyiv or every Ukrainian port. Ukraine wins by holding on.

See [PLAN.md](PLAN.md) for the full design and milestones. This is **milestone 1**:
a playable skeleton on a ~50-location test map.

## Play

```bash
npm install
npm run dev      # open the printed localhost URL
```

Click a location with your units to select them (untick any you want to leave
behind). Green locations are move destinations, red ones are attack targets;
hover a red one to see the odds. The **Rules** button explains everything.
The game autosaves in the browser.

## Develop

```bash
npm test         # engine tests (Vitest), including full bot-vs-bot games
npm run build    # type-check and build to dist/
BALANCE_REPORT=/tmp/balance.txt npx vitest run src/engine/balance.test.ts
```

- `src/engine/` – pure rules engine (state + action → new state, seeded RNG). No UI code.
  - `rules.ts` holds the tunable numbers (combat table, weather, supply range).
  - `bot.ts` is a simple greedy player used for balance checks.
- `src/data/` – test map and order of battle.
- `src/ui/` – React + SVG board and side panel.
