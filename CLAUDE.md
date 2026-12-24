# Dungeon of Rhune (Godot 4.7, GDScript)

The game: ALL DUNGEON. You start in the Refuge (a plain dungeon hall: the townsfolk, the stash,
Maren's map table). Expeditions: a branching map (6 steps of 2-3 rooms + the Warden's vault) you
pick your way through; each room is one sealed arena (waves, then a chest) whose type grants a
stacking boon for the expedition; greedy rooms double it but add stacking afflictions (Threat
feeds the loot); boons/afflictions synergize. Beating the Warden opens the next tier (no floors,
no floor 100). Death loses the expedition, not your items. Modes: Season/Eternal x Trade/SSF,
one stash per pair, hero roster; trading is planned. Gear is the whole build: no classes, no
skills, no skill trees, no mana, no potions (one rejuvenation flask on a cooldown). Levels only
give attribute points. Keep it that way unless asked; "we'll build it out later".

Ships on **Steam** (Godot desktop exports + optional GodotSteam GDExtension) and the **web**
(Godot Web export). There is no RUN.game, no Electron, no npm anymore. Never re-add them.

## File Structure

- **project.godot**: autoloads (order matters: View, Platform, Art, Game), input map (all hotkeys
  are actions), Compatibility renderer, nearest filtering, pixel snapping, NO stretch mode,
  `[rhune] steam/app_id` (0 = no Steam), custom user dir "Dungeon of Rhune".
- **scripts/main.gd** (scenes/main.tscn): boot → loading screen (warms every texture via
  `Art.warm`) → menu (hero roster; new hero picks realm + mode) → playing. While playing, the zone
  follows `Game.ui.location`: refuge → `ArenaBuilder.build_refuge()`; room → `ArenaBuilder.
  build_room(expedition, node)` + an `Arena` (`Game.ui.room` = node id). Owns World (zone +
  ZoneRuntime) and the UI CanvasLayer
  (scaled by `View.ui_scale`, root Control sized `View.ui_size`). Sets
  `Viewport.oversampling_override = ui_scale`. Flushes the save on focus loss and window close.
- **scripts/autoload/**: `view.gd` (world zoom, UI scale, look, 3D quality; prefs in user://view.cfg),
  `platform.gd` (Steam via `Engine.get_singleton("Steam")`, fullscreen, quit, achievements,
  `dev_tools`), `art.gd` (art_meta.json, character frames, tile coords, cached textures),
  `game.gd` (the session: `save`, `commit()`, `flush()`, `sheet()`, `ui` + `set_ui()`, toasts,
  the flask (`drink_flask`, `flask_fraction`, on the game `clock`), expeditions (`expedition()`,
  `start_expedition`, `enter_room`, `room_cleared`, `finish_expedition`, `abandon_expedition`,
  `return_to_refuge`), roster (`roster`, `select_hero`, `add_hero`, `delete_hero`), the stash
  (`stash()` / `stash_key()`: one per realm:mode), world bridge signals `drops_requested` /
  `float_text_requested`).
- **scripts/content/expeditions.gd** (ROOMS, BOONS, AFFLICTIONS, SYNERGIES, DREADS, THREAT_*)
  + **scripts/systems/expedition.gd** (generate (seeded), options/enter/complete, hero_stats
  (fed into CharacterSheet), monster_mods (fed into Arena/Mob), level_of (tier*4 + step),
  start/finish/abandon). State is plain JSON on `hero.expedition`. **scripts/content/seasons.gd**:
  realms (CURRENT season, eternal), modes (trade/ssf), `migrate()` for ended seasons.
- **scripts/content/**: pure data (static funcs + static var caches). **scripts/systems/**:
  rules (static funcs). Port of the old TS with the SAME dictionary keys (camelCase:
  `baseId`, `uniqueValues`...) so saves are unchanged. `Rng` is mulberry32, bit-identical to the
  TS build.
- Zones are built in code (no hand-made scenes): Ground + Shade TileMapLayers, Decals, Things
  (y-sorted), Items, Blockers, Spawn. Node types in **scripts/world/**: `Prop`
  (art/block/action/approach_dy, anchored at the visible base; put a base on a tile line when
  it has an action, or its approach point lands in its own footprint), `NpcSpot`, `Blocker`,
  `Zone` (root: zone_name, level, ambient, fog_density, hero_light).
- **scripts/stage/** (the picture; no rules here): `stage.gd` (`Stage`: a Node3D under the hidden 2D
  Zone; 32 world px = 1 unit, floor (x, y) → (x/32, h, y/32); isometric perspective camera,
  key light + the hero's light, props, projectiles, bursts, flashes, `screen()`/`ground()`/
  `body_hit()`/`prop_rect()` for labels and picking; a shader cut-out opens whatever hides the
  hero), `stage_look.gd` (the looks and their numbers: GRIT 0 "32-Bit" F1, HORDE 1 F2, and the
  retired code-sculpted INK 2, TABLETOP 3, kept until the user picks; the build's light colour and
  boon motes), `cast.gd` (GRIT/HORDE: which artist-made model, gear and clips each kind uses;
  loading and baking), `model_view.gd` (poses them; attack clips are scrubbed by the game's swing
  and wind-up; GRIT = 12 poses/s, 16 directions), `room_kit.gd` (props and Horde masonry from models), `stage_env.gd` (walls tall at the back, low in front; abyss / table),
  `stage_props.gd` (one sculpt per Prop art id, with its flames and light), `figures.gd` (hero,
  townsfolk, monsters by `Monsters` id) + `actor_view.gd` (posing, spawn, death), `sculpt.gd`
  (mesh kit: lathe, limb, ball, box; vertex alpha = own glow, UV.x = material kind),
  `paint_map.gd` (floor stains, a SubViewport). Surfaces: `handmade.gdshader` (GRIT/HORDE), `outline.gdshader`,
  `grit_screen.gdshader` (GRIT: ~300 lines, dithered onto `art/surface/grit_lut.png`),
  `lit.gdshader` (INK/TABLETOP) (STYLE swapped in by `StageLook.shader`), `glow.gdshader` (additive light shapes). `View.look_changed` →
  `ZoneRuntime._relook()` rebuilds the stage mid-fight.
- **scripts/world/arena_builder.gd** builds the Refuge and every room's PLAN as a Zone at runtime:
  an axis-aligned shape (refuge / hall with bays / cross / court with stone islands; never
  diagonal walls) in meta `grid`, then dressed by the room type (wall art between the torches, tall
  props on the shoulders / flanking the door in a court, low props scattered, a floor sigil in the
  room colour, spawn circles, door). Its tile layers and Prop sprites are never drawn.
    **arena.gd** runs a room (waves (Swarming/Relentless), Mob AI (straight at the hero when clear, else the nav flow field
  `ZoneNav.flow_to/flow_step`), projectiles (collide on the same feet line the shooters' thin
  line-of-sight checks), every hit both ways (Embers/Frostbite add elemental shares), XP/drops,
  death (loses the expedition), the chest (leaned by room type, +1 roll per 4 Threat), the exit
  (opens the map; the vault's finishes the expedition); a Sanctuary clears on entry). Monster
  numbers and level scaling: scripts/content/monsters.gd (tuned with campaign_test.gd).
  `ground_items.gd`: loot is never drawn as the item: name label + floor ring + beam sized by tier
  (`TIERS`), spark flight, landing burst, light for rare+. `rect` is in screen px.
- **scripts/world/zone_runtime.gd**: brings a Zone to life (nav from terrain + footprints +
  blockers, player, NPCs, ground loot, hover/click, camera, the hero's attacks: walk into range,
  swing timed by attack speed, `Arena.player_attack` at 55% of the swing). `interact.gd`: what
  using things does (dialogs, panels, the map table / Deep Gate, chest, exit, portal). Loot labels, life bars and float
  text live on the `Overlay` CanvasLayer in UI px, pinned with `Stage.screen()`.
- **scripts/ui/**: all UI built in code. `ui_kit.gd` (palette, fonts, 9-slice pixel frames,
  widget factories), `ui_panel.gd` (base window: rebuilds its body on `Game.changed`, deferred),
  `playing_ui.gd` (panel slots, the full overlay (`Game.ui.overlay` = "map" → `panels/
  map_panel.gd`), hotkeys incl. M map, T refuge), `hud.gd`, `main_menu.gd`, `grid_view.gd`,
  `item_icon.gd`, `ui_tip.gd` + `item_tooltip.gd`, `panels/`.
- **assets/models/**: CC0 models and clips (KayKit, Quaternius; `CREDITS.md` there: record source and
  licence of anything added). Godot can't read quantized .glb: run `tools/models/unpack_glb.py` first.
- **assets/**: `art/` (packed by tools/art/pack.py + art_meta.json; `art/glow/` = each prop's
  light-emitting pixels, `glow` clusters in art_meta), `fonts/` (re-gridded pixel fonts, see its
  README), icon.
- **tests/test_systems.tscn**: rules tests. **tools/godot/**: builders + test drivers.
- **export_presets.cfg**: Windows Desktop, Linux, macOS, Web → `builds/` (ignored).
  **steam/**: SteamPipe templates. **STEAM.md**: the release guide.

## Key Patterns

- **Units**: rules in WORLD PIXELS on a flat floor (32px tiles), the stage in tiles, UI in UI
  PIXELS (32px per inventory cell; whole scale factors, 1.5x on mid-size windows). Never scale UI
  art by non-integers. Text is the plain Jersey 10
  at 10 (body/captions) and 20 (titles); the gothic Jacquarda is for the logo only (36)
  (`UiKit.STYLES`). Keep text bright on dark panels (PARCH/DIM). UI layouts must fit ~800×450
  UI px (min 690×430). No ✓ ★ → glyphs in the fonts; use ASCII.
- **Colour**: every colour the UI, loot and toasts use is a constant in `scripts/content/palette.gd`
  (60% ink, 30% bone, 10% ember; each strong hue means one thing: gold = yours/active/money, red =
  danger/life, teal = rhunes; tiers magic blue, rare yellow, unique orange, rhune teal). Never write
  a new hex in UI code. The Ink look follows it: quiet slate stone, dark monsters with one lit edge,
  script only near the hero. Item icons are graded to it by `tools/art/grade.py` (pack.py runs it).
- **Textures**: get them through `Art` (cached). A texture first loaded inside `_draw()` renders
  white, which is why main.gd warms them all at boot.
- **Game → UI**: `Game.commit()` emits `changed` (panels rebuild); `Game.set_ui({...})` emits
  `ui_changed(keys)`. Never per-frame. **UI → game**: `Game.ui` fields the runtime reads, or
  direct calls (`Interact`, `Actions`, `Economy`).
- **Max 8 lights per mesh** (Compatibility renderer): the room is cut into 7x7-tile chunks for
  that. Only the key light and the hero's light cast shadows.
- **Mouse routing**: full-screen UI containers are `MOUSE_FILTER_IGNORE`; panels `STOP`. World
  clicks arrive in `ZoneRuntime._unhandled_input`; world hover is skipped while
  `gui_get_hovered_control()` is set. Buttons are `FOCUS_NONE` (Space/Enter must not press them).
- **Content vs systems**: new items/affixes/uniques/rhunes/monsters are DATA in
  `scripts/content/`; rules in `scripts/systems/`. Tooltips and stats are derived, so
  rebalancing data updates existing saves. Stats are string ids (`res:fire`, `seek:rhune`,
  `tagPct:projectile`, `flaskRecovery`, `quirk:<id>`). Attack tags: melee / ranged+projectile
  (bows) / spell+projectile (caster weapons). Attribute ids stay might/finesse/vigor/spirit;
  players see Strength/Dexterity/Stamina/Intelligence.
- **Gear rules**: 4 ring slots (ring1-ring4). Belts roll `charmSlots` (1-8); charms (bases
  curio_*) count ONLY in the equipped belt's `charms`, taking `charmSize` slots (1/2/3).
- **Save mutations**: mutate `Game.save` / `Game.hero()`, then `Game.commit()` (1.5s debounced
  autosave; `Game.flush()` saves now). Item movement goes through `Actions`.
- **Errors**: rules return `""` for success or an error string; optional dicts return `{}`.
  JSON numbers load as floats: `SaveIO` normalizes them back to ints.
- **Platform posture**: only `platform.gd` touches Steam/OS; every call must degrade gracefully.
  The game runs identically with no GodotSteam addon, App ID 0, or no Steam client.
- **GDScript gotchas**: `var x := dict.key` fails to infer, so type it (`var x: bool = ...`).
  Warnings about Variant inference are errors. In `-s` tool scripts, autoloads are not globals
  at compile time. Load game scripts at runtime (see tools/godot/run.gd).

## What to Modify

- **New room type** → an entry in `Expeditions.ROOMS` (+ its boon in BOONS); dressing comes from
  its `wall`/`props`/`color`. New afflictions/synergies/dreads are data there too. Re-run
  `tools/godot/room_shots.gd` to look at it; run the campaign bot to check balance.
- **New look for a thing in the world** → use an artist-made CC0 model (the user rejected
  code-sculpted figures: "looks like AI in a bad way"): a monster in `Cast.KINDS` (by its Monsters id),
  a prop in `RoomKit.prop` (by art id; falls back to the sculpts in `StageProps`). Check BOTH looks:
  `tools/godot/stage_shots.gd <out_dir> [0|1] [room]` (posed fight, loot, near wall) and
  `room_shots.gd <out_dir> [types] [0|1]`. The user is choosing between 32-Bit and Horde.
- **New item icon / UI art** → prompt in `tools/art/spec.py`, `gen.py` (`--only x --variants 3`), then
  `pack.py` (which colour-grades icons). The packed world sprites (props, chars, tiles) are leftovers of the pixel-art look;
  Prop still reads their size, the menus still use some.
- **Loot tuning** → `scripts/content/treasure_classes.gd` (TCs + `QUALITY_TUNING`), affix tiers
  and weights in `affixes.gd`; check with the Loot Lab (`` ` ``).
- **UI** → `scripts/ui/` (new left panel: add to `PlayingUi._make_left`). Palette: `UiKit`.
- **Hotkeys** → Project Settings → Input Map + `PlayingUi._unhandled_input`.
- **View scale** → `WORLD_TARGET_H` / `UI_TARGET_H` in `scripts/autoload/view.gd`.
- **Steam** → App ID in project.godot `[rhune]`; achievements in `scripts/content/achievements.gd`
  (must match Steamworks API names); release steps in STEAM.md.

## Verification

- `godot --headless --path . --import` clean (no SCRIPT ERROR); `godot --headless --path . -s
  tools/godot/smoke.gd` loads every script (`SMOKE bad=0`).
- `godot --headless --path . res://tests/test_systems.tscn` → `RESULT 272/272`.
- `xvfb-run -a -s "-screen 0 1600x900x24" godot --path . --audio-driver Dummy --resolution
  1600x900 -s tools/godot/run.gd -- res://tools/godot/play_test.gd` → `PLAYTEST OK` (includes
  "every NPC and usable object is reachable", chart → click a room on the map → fight → T).
- Screenshots: same with `res://tools/godot/shots.gd <out_dir>` (also try 1366x768 → UI 1.5x);
  `res://tools/godot/room_shots.gd <out_dir> [types]` shoots the Refuge, every room type, the map.
- Dungeon: same with `res://tools/godot/dungeon_test.gd [out_dir] [tier]` → a bot charts an
  expedition and clears two rooms picked off the map → `DUNGEON OK`.
- Balance: `godot --headless --path . --fixed-fps 60 --audio-driver Dummy -s tools/godot/run.gd --
  res://tools/godot/campaign_test.gd 4 [max_deaths] [greed]` → a gear-managing bot plays
  expeditions through Tier 4 (one line per room, one per expedition) → `CAMPAIGN OK` (expect
  20-25 game minutes, level 21-25, 0-1 deaths, usually at the first Warden after a greedy path;
  it's random, so run 3 in parallel after touching monsters.gd, expeditions.gd, AI, XP or loot).
- `godot --headless --path . --export-pack "Linux" builds/pck/rhune.pck` then
  `godot --main-pack builds/pck/rhune.pck` boots to the menu (checks export filters).
