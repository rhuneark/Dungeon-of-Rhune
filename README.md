# Dungeon of Rhune

You're an idiot with a legendary hammer standing in a swarm of nonsense monsters that auto-die
around you. Every floor is a fresh screen of chaos, every drop glows with how much you should
care about it, and no two hammers are ever the same hammer.

Built on Pixi.js v8 + React 19 + Tailwind v4 + Vite + TypeScript + the RundotGameAPI SDK.

## Get Up and Running

```bash
npm install
npm run dev            # opens the game at http://localhost:5173
```

You should see: black cover → loading bar → main menu → Play → an isometric hub you walk
around → Enter Dungeon → telegraphed combat with dash, slam and auto-attacking gear.

```bash
npm run build
rundot deploy          # or: npm run deploy
```

Before your first deploy, replace `public/thumbnail.jpg` with real game art — **exactly
512×512, JPG** — and confirm `game.config.prod.json` has a real `gameId` (from `rundot init`).

## Controls

| | Keyboard / mouse | Touch |
|---|---|---|
| Move | WASD / arrows, or hold left mouse | Hold anywhere |
| Dash (2 charges, invulnerable) | Space or Shift | Dash button |
| Slam (needs a full meter) | Q or right-click | Slam button |
| Use station / pick Pillar | E, or click it | Tap it |
| Bag / Build | I / C | HUD buttons |

## Core Loop

1. Pick a tier at the Dungeon Entrance and drop in. Gear attacks on its own when something is
   in reach; your job is position, dash timing, and when to spend the slam.
2. Every enemy attack is drawn on the floor before it lands, and the drawing is the hitbox.
   Touching an enemy never hurts. Columns block bodies and enemy shots, not yours.
3. **Perfect dodge**: dash through a hit as it lands and enemies crawl for a second, your
   weapons refresh, and the slam meter jumps. Kills and hits also fill the meter.
4. Clear the floor → loot bursts from the last kill → choose one of two Pillars (run-long
   buffs; red-spiked ones are risk/reward) → next floor. Every 10th floor is a boss.
5. Die or Exit to return to the hub. Depth unlocks tiers; loot, Rhunes, crafting, bounties and
   the skill tree all feed the next run. Opening a panel mid-run pauses it.

## Rendering, and how to change the art

No image assets yet, on purpose. Everything is real 3D geometry built and lit in code, and three
candidate art directions are playable side by side. Press **1 / 2 / 3** (or use the picker at
bottom left) to switch at any time, including mid-fight:

1. **Living Ink**: creatures are glowing brushstrokes; kills splash ink that stays on the floor.
2. **Haunted Tabletop**: carved pieces hop and topple on a board lit by one candle.
3. **Carved from Light**: near-black; the hero's light takes its color and pattern from the
   equipped elements, Rhunes and the run's Pillars (`systems/essence.ts`).

How it fits together:

- The simulation runs on a flat ground plane; `src/game/view/iso.ts` is the only file that
  knows the view is isometric. Its two constants set the camera angle (`view/lit/shader.ts`
  repeats them for the GPU).
- Everything visible in the world comes through the `Look` interface in `src/game/view/look.ts`.
  Looks hold no gameplay state, which is what makes live switching safe.
- `view/lit/` implements all three: `litLook.ts` (what makes each style different), `shader.ts`
  (lighting, shadows, pits, perspective), `world.ts` (uniforms, the floor's paint map),
  `sculpts.ts` (models), `environments.ts` (walls, abyss, table), `builder.ts` (modeling kit).
- Perspective only shifts things above or below the floor, so attack warnings on the ground
  always match their hitboxes.
- Hitstop, shake, sparks, telegraphs and damage numbers live in `view/fx.ts` and `camera.ts`
  and carry over to any look. Combat-feel numbers are the `FEEL` table in `dungeonScene.ts`.
- On slow devices `pixiApp.ts` lowers render resolution automatically.

Pits: dash across them, shoot over them, and knock enemies in (line the enemy up with the hole,
slam, or bait a charge).

## Where Things Live

```
src/game/scenes/dungeonScene.ts   // a run: rules, damage, abilities, floors, loot
src/game/scenes/hubScene.ts       // the hub and its stations
src/game/combat/arena.ts          // floor layout + collision
src/game/combat/enemyBrain.ts     // enemy behavior (approach, wind up, act, recover)
src/game/data/enemies.ts          // enemy + boss roster and their attack patterns
src/game/data/                    // rarity, base types, affixes, tiers, rhunes, pillars, skills
src/game/systems/                 // item rolling, stats, save, progression, crafting, quests
src/game/view/                    // iso projection, Look interface, lit looks, effects
src/game/camera.ts, input.ts      // follow camera + shake; movement + buffered actions
src/game/dungeonController.ts     // scene events -> store + persistence
src/ui/                           // React: HUD, run overlay, panels
```

## First-Playable Scope (v1)

- 4 starting tiers (The Whimper / The Ruckus / The Mayhem / The Oblivion), floor-depth gated.
- Solo endless floors, dash/slam plus auto-attacking gear (melee AoE, ranged projectiles,
  multi-shot/pierce/splash on ranged, elemental damage that can be independently amplified per
  element).
- 9 hand base types (Hammer, Dagger, Axe, Frostbrand, Wand, Bow, Staff, Orb, Shield) + 3-4 base
  types per armor slot + 4 jewelry types.
- 30 StatBlock attributes (`src/game/data/types.ts`) — damage/defense basics plus revive chance,
  luck, salvage bonus, floor-clear heal, knockback, regen, splash radius, and more.
- Gear affixes aren't just flat stats anymore: every item can also roll a proc affix — "X% chance
  on [hit/crit/kill/move/being hit/floor clear] to [throw N daggers, explode, heal, boost an
  element, ...]" (`src/game/data/affixes.ts`'s `PROC_AFFIXES`, resolved by
  `systems/procAffixRuntime.ts`). 21 of them today, mixed into every slot's pool.
- 24 Rhune effects across 6 kinds (stat bonus, on-hit status proc, on-kill trigger, movement
  trail, elemental amplifier, aura), 1 shared pool, 3 sockets — see `src/game/data/rhunes.ts`.
  Rhune procs and item proc affixes are two independent systems that both hook the same combat
  trigger points, so they stack.
- 5-tier rarity with glow color + affix-count gating; comedic static-word-bank item names
  (45 prefixes x 45 suffixes = 90 words).
- Salvage-for-currency inventory sink, plus a Blacksmith to spend it on affix rerolls or crafting.
- Cloud-saved inventory, equipped gear, tier-unlock state, and per-tier floor record via
  `RundotGameAPI.appStorage`. Best-floor leaderboard per tier via `RundotGameAPI.leaderboard`
  (mode `tier-N`) and floor-depth/best-floor stats via `RundotGameAPI.stats` — both best-effort
  and safe to run without a configured leaderboard/stats backend.

Cut for later (see the build brief): real-time co-op through the portal, hub pets/NPCs,
AI-generated names/art, expanded base-type roster, per-tier stat dashboards.

## RUN.game Tips

- Use `RundotGameAPI.log()` for debug messages so they show up inside the RUN.game host.
- Need storage, ads, haptics, or CDN helpers? The [RundotGameAPI docs](https://series-1.gitbook.io/rundot-docs) walk through every API with examples.
