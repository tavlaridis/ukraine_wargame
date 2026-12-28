# Ukraine 2022 wargame: build plan

A two-player operational wargame covering the opening weeks of the 2022 invasion
(24 Feb → early April). It is inspired by the *style* of Slitherine's *Battle of the
Bulge*: a small number of simple, chunky units with distinctive names and insignia,
a point-to-point road map, supply that matters, and an attacker racing the clock.
All rules, art and data here are our own.

## 1. Victory conditions

| Side | Wins if… |
|------|----------|
| **Russia** | At any dusk check it controls **all of Donetsk and Luhansk objectives** **AND** either **(a) Kyiv** or **(b) every Ukrainian coastal port** (the coastline is cut). Achieving this ends the game immediately (sudden death). |
| **Ukraine** | Russia has not met the condition when day 14 ends. |

- **Kyiv** = the Kyiv city node(s). Russia must occupy them, not merely surround them.
- **Coastline cut** = Russia controls every node tagged `port`: Izmail, Odesa, Mykolaiv, Kherson, Berdiansk, Mariupol (Odesa is the hard one, which is the point).
- **Donetsk/Luhansk** = a set of objective nodes in each oblast (Starobilsk, Sievierodonetsk, Lysychansk, Popasna, Bakhmut, Sloviansk, Kramatorsk, Kostiantynivka; Popasna and Kostiantynivka added 18 Dec 2026). Volnovakha was tested as an objective and left out: covered by the Mariupol garrison, it stalled Russia the way Mariupol did. Mariupol counts only as a port, not as a Donbas objective (Angelo, 16 Dec 2026), so Russia can win through Kyiv without first taking the city that held out until May. Russia starts holding the 2014 separatist areas.
- Optional later: a **points tiebreak** (cities held, units destroyed) so a narrow Ukrainian survival and a rout read differently.

## 1a. Design intent: a race before the front hardens

Like the German drive in the Ardennes, the Russian opening is a gamble on speed. Russia starts with overwhelming strength, initiative and freedom of movement, and has to turn that into Kyiv or the coast before Ukraine **stabilises** and the war becomes a battle of attrition that Russia cannot win inside 14 days. Every system pushes the same way:

- **Planned offensive vs. surprised defender (Angelo, 16 Dec 2026).** As in the Ardennes, the attacker starts organised and committed; the defender is caught by surprise and wins by reinforcing. Russia starts with the bigger army, mostly infantry (motor rifle armies and brigades, airborne, DPR/LPR proxies, Rosgvardia), with every staging area full on day 1. Ukraine starts with thin peacetime garrisons at the front and in its cities, and most of its brigades arrive over days 2–8 as a reinforcement stream, on top of daily Territorial Defence. Russia is racing those arrivals.
- **Russia peaks on day 1 and declines.** Its units are at full strength and in supply on day 1 but get no new divisions until late. The Logistics pool shrinks the further units drive and refills slowly, so a stalled column loses steam.
- **Initiative drifts to Ukraine.** Besides the swings from combat, the track moves 1 point toward Ukraine at the dawn of days 4, 8 and 11 ("the shock wears off"). Russia can only hold it by taking cities.
- **Ukraine gets stronger every day.** Territorial Defence brigades appear in held cities from day 2, regular reserves arrive from the west from day 4, and from about day 6 **Western aid** (anti-tank weapons) gives Ukrainian defenders +1 column against armour.
- **Ukrainian positions harden.** Units ordered to dig in are **dug in** from dusk the next day if they stay put: attacks on them are −1 column, until they move or attack. By the second week, an unbroken Ukrainian line is very costly to crack.
- **Speed wins, sieges lose.** Bypassing a city is legal, but cities left in Ukrainian hands block supply lines through them. So Russia must choose between racing for Kyiv or Odesa and clearing its flanks. That is the central dilemma of the game.

The target feel is: days 1–4 are fluid, with breakthroughs and encirclements; days 5–9 are the crisis, where Russia makes or misses its decisive push; days 10–14 are a grinding line where Russia needs a big earlier gain to still win.

## 2. Tech stack (recommendation)

**TypeScript + Vite, rendered in the browser with SVG, no backend for the MVP.**

- **Game engine** (`src/engine/`): pure TypeScript, no UI. State in, action in, new state out. A seeded RNG keeps every game replayable and makes replay and undo trivial.
- **UI** (`src/ui/`): React + SVG map. SVG makes nodes, roads and unit counters clickable and zoomable without a game engine.
- **Data** (`src/data/`): map nodes/edges, units and setup as JSON, so balance tweaks need no code.
- **Players**: one human against the computer (either side), or **hot-seat** (two people, one screen), with save/load to a file. No online play (dropped, Angelo, 16 Dec 2026).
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

**Days and actions.** The game is **14 turns, one per day (24 Feb → 9 Mar)**. Each day is played as a series of **actions** that alternate between the players. One action = activate the units on one node to **move**, **attack**, or **move then attack**. A unit can be activated once per day.

Each day runs:
1. **Dawn:** roll weather, decide initiative, check supply, place reinforcements.
2. **Actions:** the side with initiative acts first, then the players alternate until both have used up their actions or passed.
3. **Dusk:** out-of-supply losses, tired units recover if they did not act, victory check.

**Weather** (rolled each dawn, weighted toward worse as March starts) sets the base number of actions per side:

| Weather | Actions each | Effects |
|---|---|---|
| Clear / frozen ground | 4 | All roads open, air support available |
| Overcast | 3 | No air support |
| Rain / thaw | 2 | Minor roads closed to heavy units, +1 MP on roads |
| Mud (*rasputitsa*) | 2 | Heavy units stay on highways, attacks off-road at −1 column |

**Initiative** is a track from −3 (Ukraine) to +3 (Russia). It starts at +3. The side holding initiative acts first and gets **+1 action per point** (so Russia starts with 4+3 = 7 actions against Ukraine's 4 on a clear day). It moves toward the other side when an attack fails, a unit is destroyed, a unit runs out of supply, or the Logistics pool runs dry. It moves back when cities fall. So Russia's head start slips away unless it keeps winning.

**Units.** Each counter has: name, insignia, type (armour, mech, motor rifle, airborne, marines, territorial defence, artillery), **strength steps (1–4)**, **movement points**, and **readiness** (fresh / tired). Losses remove steps; 0 steps = destroyed. Max 3 units per node.

**Movement.** Spend MP along edges (highway 1, road 2, minor 3, crossing +1). Entering an enemy-adjacent node stops movement (zone of control). Weather (see above) closes roads and slows movement.

**Combat.** Attacker picks units on one node and an adjacent target; a stack that has just moved there can be joined by idle units already on that node. Compare total attack vs defence (× terrain: city ×1.5, major city ×2, river crossing ×1.5) → odds column → one d6 on a small results table giving step losses for each side and defender retreat. Russia, Belarus and Crimea are closed to Ukrainian moves and attacks. Attacking makes units *tired* (halved attack next day unless they rest).

**Supply (the heart of 2022).** A unit is in supply if it can trace a path of friendly or empty nodes to a supply source within N edges (Russia: border nodes in Russia, Belarus and Crimea; Ukraine: the western map edge; a friendly major city supplies only its own garrison). Out of supply: can't attack, loses a step at each dusk. Russia also has a daily **Logistics pool** that units must spend to attack far from the border, so long thrusts stall unless the player pauses to build up, like the Kyiv convoy.

**Asymmetry.**
- Russia: strong opening (initiative at +3, no fog on day 1), airborne drop on Hostomel on day 1, a much larger and mostly infantry army on the board from day 1, and only a couple of late reinforcements.
- Ukraine: a thin start (12 brigades) but **mobilisation**: about 20 brigades arrive on a schedule over days 2–8, Territorial Defence units form daily in held cities, and Ukraine can blow up bridges. Defence bonus in cities makes Kyiv, Kharkiv, Chernihiv and Mykolaiv tough nuts.

**Fog of war** (milestone 3): you see enemy units adjacent to yours; others show only as "unknown unit" markers.

**Encirclement** (milestone 5): defenders that cannot trace supply to their home sources (Russian depots, the Ukrainian western rear) defend at half strength, cannot dig in and cannot refuse a retreat in a city. Kyiv feeds its own garrison, but once Russia sits on all four roads into it (Hostomel, Makariv, Vasylkiv, Brovary) it is under siege. This is how Kyiv can fall; keeping one road open is Ukraine's main job.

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

1. **MVP: playable skeleton (hot-seat).** Vite/TS/React scaffold, engine with state + actions, ~30-node test map, 8–10 units a side, 14 days with weather, initiative and alternating actions, move + combat + simple supply + victory check. *Goal: two people can finish a game.*
2. **Real map & full roster.** Full node graph of Ukraine with editor mode, complete OOB and setup, reinforcement schedule, unit insignia, save/load, rules page. *Done: 103 locations, 26 Russian and 24 Ukrainian formations at start plus 12 scheduled reinforcements and 16 Territorial Defence brigades. Bot-vs-bot Russia still wins only ~2/40, almost always because Mariupol holds; that is a milestone 5 question (see below). After the opening rework (bigger Russian start, Ukrainian reinforcement stream) Kyiv falls in about 26 of 40 bot games but Mariupol holds in all 40, so Russia still wins 0/40.*
3. **Depth.** Logistics pool, bridge demolition, fog of war, readiness, combat odds preview, turn log/replay. *Done: Logistics pool (attacks far from the border cost points; running dry costs initiative), bridge demolition (3 Ukrainian charges from day 2, Russian pontoon repairs), fog of war (stacks visible, identities only next to your units; Russia sees all on day 1 and further in clear weather), odds pop-up with the six die results, war diary by day filtered by fog, full-game replay, undo for moves (never for attacks or anything that revealed enemy units), and Human vs computer as the default mode. Bot-vs-bot Russia wins 15/40 (was 25/40). Most earlier Russian wins came from the Ukrainian bot leaving Kyiv empty on day 1; with Kyiv garrisoned Russia wins about 2/40 even under milestone 2 rules. Angelo (16 Dec 2026): ship now, Russia may be slightly unfavoured, rebalance in milestone 5 after fixing the bot.*
4. ~~**Online play.**~~ *Dropped (Angelo, 16 Dec 2026): the game is played against the computer or hot-seat on one screen.*
5. **Balance & computer opponent.** *Done: a new computer opponent that plays either side (it scores every legal move, attack, air assault and bridge action; Russia drives concentrated stacks at what it still needs and grows bolder as the days run out; Ukraine keeps Kyiv and the roads into it held, guards its last Donbas objectives, feeds reinforcements to the worst gaps and otherwise stays put to dig in). New rules: **encirclement** (defenders cut off from home supply fight at half defence and cannot refuse a retreat; a major city cut off from the western rear is under siege), **air assaults onto airfields** up to 5 roads away (Hostomel and Vasylkiv), a **dug-in position that takes a loss is broken**, Western anti-tank weapons now only blunt attacks that include tank formations, Russian supply range 5 (was 4), and Russian formations +1 attack (Bulge principle: Russia starts bigger). Bot-vs-bot over 100 games: Russia wins 22/100, almost always by taking Kyiv after closing the ring around it. The new bots beat the old ones from both sides (new Russia vs old Ukraine 72/100; old Russia vs new Ukraine 0/100).*
6. **Polish.** Sound, animations, tutorial, difficulty levels for the computer. *Done: synthesised sound effects (Web Audio, no files; mute button remembered), animations (counters slide along their moves, shells and a blast on each attack, a flash when a location changes hands, a rolling die, a banner for each new day; all off under "reduce motion"), a first-visit welcome screen with a guided 11-step tutorial (Russia vs an easy computer; hands-on steps tick off when you select, move and attack), and computer difficulty. Normal is the balanced game, unchanged. Easy: the computer plays loosely (random wobble on its choices, wants one more odds column before attacking, Ukraine guards less) and gets one action a day fewer. Hard: one extra action a day. Bot games, 60–80 per setting, computer's win rate: as Russia 9% easy / 27% normal / 41% hard; as Ukraine 56% / 73% / 90%.*

## 7. Decisions

Settled with Angelo (16 Dec 2026):
- **Stack:** web game (TypeScript + React + SVG).
- **Players:** human vs computer is the default (human Russia vs computer Ukraine), and the human can pick either side; hot-seat for two players on one screen. No online play (Angelo, 16 Dec 2026).
- **Clock:** 14 turns, one per day, with actions per day set by weather and initiative.
- **Names:** real unit names.
- **Map scale (milestone 2):** locations are placed geographically but nudged apart where the map is dense (Kyiv, the Donbas), like a board game map. Use the editor to adjust.
- **Bigger map (19 Dec 2026, Angelo asked for about 200 locations):** 103 → 198 locations. New towns (Irpin, Boryspil, Fastiv, Kreminna, Siversk, Toretsk, Avdiivka, Vuhledar, Nikopol, Kakhovka-side towns and more) sit at their real positions on 1.4× larger board coordinates (projection SCALE 140), spread apart just enough for counters. Existing ids are unchanged, so the setup, events and old saves still work (a save from the old map gives each new location to whoever held the nearest old one). Movement points went up about a third (6→8, 5→6, 4→5, 3→4) and Russian supply range 5→7, air-assault ranges 3→4 and 5→6, far-logistics range 3→4, because routes are now about 25% longer in hops. The bot prefers air assaults onto airfields (AIRFIELD_DROP_BONUS); without it Kyiv almost never fell. Bot-vs-bot Russia 43% over 400 games, all wins still via Kyiv.
- **Territorial Defence (22 Dec 2026):** a brigade whose city is full now waits for room instead of being lost. Bot-vs-bot over 400 games (seeds 1-400): Russia 49%, against 51% before.
- **Computer Russia's strategy (22 Dec 2026, Angelo found it easy to hold western Kyiv):** it spent its opening actions on the Donbas, which falls in about 97% of games anyway, while Ukraine filled Kyiv. Now the Donbas counts for less on days 1-2 and the locations around Kyiv for more, and from day 7 it turns to the coast if Kyiv is neither taken nor surrounded. Measured against a test Ukraine that masses on Kyiv's west bank (`src/engine/testing/holdWest.ts`), 120 games on seeds not used for tuning: Russia wins 68% (was 37%). Against the computer Ukraine, 400 games: 82% (was 49%), **well over the 45% target, so the balance needs another pass**. Taking away the 2 extra day-1 actions hardly helps (79% over 100 games). The urgency of the last week makes no measurable difference, before or after. Also tried and dropped: giving every stack its own job so that none queue up, which spread Russia's few actions too thin.
- **Computer Ukraine's defence of Kyiv (22 Dec 2026, Angelo asked):** the computer's Russia surrounded and took Kyiv on day 1 in 87 of 120 games, because Ukraine never moved a unit up and struck in the same action. Now it wants a full stack of three in Kyiv from day 1, and it brings units up to counterattack together with the troops already there, above all on the roads into the city. Attackers that win move out, so it never sends everyone out of Kyiv while a Russian unit could walk or drop in, or without an action left to refill it. Against the computer's Russia, 400 games (seeds 1-400, normal): Russia wins 33% (was 82%), now **below the 45% target**. The three-unit garrison alone did next to nothing (82% of 60 games); the joint counterattack is what matters.
- **Western support (22 Dec 2026, Angelo asked, so that stacking Kyiv and the ports has a price):** a 0-10 track starting at 6. Losing a city outside the Donbas costs 1 (major city 2), retaking it wins that back, and a day without a loss adds 1. The level sets daily aid, whether scheduled brigades arrive a step short, whether Territorial Defence forms and whether the anti-tank weapons work (`SUPPORT` in rules.ts, `support.ts`). Bot-vs-bot over 400 games (seeds 1-400): Russia 46%, against 33% before. With support pinned for a whole game (100 games each, seeds 101-200) Russia wins 27% at 9, 34% at 6 and 69% at 1. The Kyiv-stacking test Ukraine (holdWest) loses 75% of 160 games with the rule and 69% without. A crude Ukraine that spreads out to the big cities still does worse than that one, because it loses Kyiv early.
- **Western support, second version (28 Dec 2026, after Angelo's games against another person: too hard to keep up, and Ukraine defended fine without it):** support falls 2 a day at most and also rises by 1 on a day a Russian unit is destroyed. Strong support gives Ukraine an extra action a day; below steady, Russian attacks get +1 column from day 4; fading costs Ukraine an action a day. Bot-vs-bot over 400 games (seeds 1-400): Russia 42.5%, with support averaging about 8 in the second week. The Kyiv-stacking test Ukraine loses 123 of 160 games, with support around 4. Pinned for a whole game (80 games each, seeds 101-180), Russia wins 18% at 9, 25% at 6, 66% at 4 and 91% at 1.
- **Mariupol (decided 16 Dec 2026):** port only, not a Donbas objective. In bot games it held in every game while it was both, which blocked every Russian win.
- **Balance:** a Bulge-style race. Russia needs a decisive first strike before Ukraine stabilises (see section 1a). Historically Russia had not taken Kyiv or Odesa by 9 March, so the Russian opening must be strong enough to make a win possible. Playtesting in milestone 5 tunes the numbers.
