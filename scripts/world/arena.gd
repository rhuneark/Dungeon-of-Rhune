class_name Arena
extends Node2D
## One room of an expedition, run like an endless horde: the room seals,
## waves pour out of the summoning circles, and when the last one falls the
## room's boon is banked (Game.room_cleared), a chest rises in the middle, the
## sealed door opens onto the map, and a portal home appears. The expedition's
## afflictions shape every monster (Expedition.monster_mods); the vault holds
## an Hourglass Warden; a Sanctuary has no monsters at all.
##
## The Arena owns the monsters (Mob), their projectiles and every hit in both
## directions; the ZoneRuntime owns the hero and asks player_attack() when a
## swing lands.

static var current: Arena

const INTRO := 1.4
const WAVE_GAP := 1.2
const SPAWN_EVERY := 0.14
const MAX_ALIVE := 42
const PLAYER_RADIUS := 10.0

var zone: Zone
var rt: ZoneRuntime
var level := 1
var exp: Dictionary = {}
var room_node: Dictionary = {}
var room: Dictionary = {}
var mods: Dictionary = {}
var is_boss := false
var calm := false
var waves: Array = []
var wave := -1
var to_spawn := 0
var spawn_t := 0.0
var gap_t := -1.0
var mobs: Array = []
var shots: Array = []
var state := "intro" # intro | fight | cleared | looted
var t := 0.0
var spawns: Array = []
var door: Prop
var chest: Prop
var portal: Prop
var boss: Mob
var rng := RandomNumberGenerator.new()
var _bars: Bars
var _dirty_t := 0.0
var _dirty := false


func setup(z: Zone, runtime: ZoneRuntime, e: Dictionary, n: Dictionary) -> void:
	current = self
	zone = z
	rt = runtime
	exp = e
	room_node = n
	room = Expeditions.room(String(n.type))
	is_boss = room.get("boss", false)
	calm = room.get("calm", false)
	level = Expedition.level_of(int(e.tier), int(n.step))
	mods = Expedition.monster_mods(e)
	rt.arena = self
	rng.randomize()
	spawns = z.get_meta("spawns", [])
	if spawns.is_empty():
		spawns = [z.get_meta("center", Vector2(600, 400))]
	door = z.get_meta("door", null)
	waves = _waves()
	_bars = Bars.new()
	_bars.arena = self
	rt.overlay.add_child(_bars)
	rt.overlay.move_child(_bars, 0)
	_title()
	Game.toast("%s%s" % [room.name, " — something waits here" if is_boss else ""], Palette.GOLD)
	if calm:
		_cleared.call_deferred()


## Wave sizes: the room level's waves, grown by Swarming, plus Relentless waves.
func _waves() -> Array:
	if is_boss:
		return [1]
	if calm:
		return []
	var out: Array = []
	var grow := 1.0 + float(mods.get("monsterCount", 0)) / 100.0
	for n in Monsters.waves(level):
		out.append(maxi(1, roundi(float(n) * grow)))
	for i in int(mods.get("extraWaves", 0)):
		out.append(out.back())
	return out


func _exit_tree() -> void:
	if current == self:
		current = null


func _title() -> void:
	var sub := "Tier %d · Room %d/%d" % [int(exp.tier), int(room_node.step), Expeditions.STEPS + 1]
	if calm:
		sub += " · Calm"
	elif state == "fight" or state == "intro":
		sub += " · Wave %d/%d" % [maxi(1, wave + 1), waves.size()] if not is_boss else " · Warden"
	else:
		sub += " · Cleared"
	Game.set_ui({"zone_title": String(room.get("name", "The Deep")), "zone_sub": sub})


## The look changed: give every monster its new body.
func relook() -> void:
	for m in mobs:
		if is_instance_valid(m):
			m.dress()
			m.view.dead_t = m.st if m.dead else -1.0


func alive() -> int:
	var n := 0
	for m in mobs:
		if not m.dead:
			n += 1
	return n


# ----------------------------------------------------------------- update
func _process(delta: float) -> void:
	if Game.ui.phase != "playing" or Game.ui.paused or not Game.has_hero():
		return
	delta = minf(delta, 0.05)
	t += delta
	var dead_hero: bool = Game.ui.dead
	if not dead_hero:
		_run_waves(delta)
	var ppos: Vector2 = rt.player.pos
	rt.nav.flow_to(ppos)
	for i in range(mobs.size() - 1, -1, -1):
		var m: Mob = mobs[i]
		if not is_instance_valid(m):
			mobs.remove_at(i)
			continue
		m.tick(delta, ppos, dead_hero)
		if m.gone:
			if m == boss:
				boss = null
			m.queue_free()
			mobs.remove_at(i)
	if not dead_hero:
		_separate()
	_move_shots(delta)
	_dirty_t -= delta
	if _dirty and _dirty_t <= 0:
		_dirty = false
		_dirty_t = 0.4
		Game.commit()


func _run_waves(delta: float) -> void:
	match state:
		"intro":
			if t >= INTRO and not waves.is_empty():
				_start_wave(0)
		"fight":
			if to_spawn > 0:
				spawn_t -= delta
				if spawn_t <= 0 and alive() < MAX_ALIVE:
					spawn_t = SPAWN_EVERY
					_spawn_one()
					to_spawn -= 1
				return
			var last := wave >= waves.size() - 1
			if last and alive() == 0:
				_cleared()
			elif not last and alive() <= maxi(1, int(waves[wave] * 0.2)):
				if gap_t < 0:
					gap_t = WAVE_GAP
				gap_t -= delta
				if gap_t <= 0:
					gap_t = -1.0
					_start_wave(wave + 1)


func _start_wave(i: int) -> void:
	wave = i
	state = "fight"
	to_spawn = waves[i]
	spawn_t = 0.0
	if is_boss:
		_spawn("warden", spawns[0].lerp(zone.get_meta("center"), 0.6), false)
		for k in mini(10, 3 + level / 10):
			_spawn(_pick_kind(), spawns[k % spawns.size()], false)
		to_spawn = 0
	elif i > 0:
		Game.toast("Wave %d" % (i + 1), Palette.DANGER)
	_title()


func _pick_kind() -> String:
	var pool := Monsters.pool(level)
	var weights: Array = []
	for id in pool:
		weights.append(float(Monsters.ALL[id].weight))
	var total := 0.0
	for w in weights:
		total += w
	var r := rng.randf() * total
	for i in pool.size():
		r -= weights[i]
		if r <= 0:
			return pool[i]
	return pool[0]


func _spawn_one() -> void:
	var at: Vector2 = spawns[rng.randi_range(0, spawns.size() - 1)]
	var bonus := float(mods.get("champions", 0)) / 100.0
	var champ := (level >= 3 or bonus > 0) and rng.randf() < minf(0.15, 0.03 + level * 0.0025) + bonus
	_spawn(_pick_kind(), at + Vector2(rng.randf_range(-18, 18), rng.randf_range(-12, 12)), champ)


func _spawn(kind: String, at: Vector2, champion: bool) -> void:
	var def := Monsters.get_def(kind)
	var m := Mob.new()
	m.arena = self
	m.setup(def, level, champion, mods)
	m.position = at.round()
	rt.things.add_child(m)
	m.dress()
	mobs.append(m)
	if m.boss:
		boss = m
		Game.toast("The %s stirs." % def.name, Palette.GOLD)


## Keep monsters from stacking into one blob.
func _separate() -> void:
	var n := mobs.size()
	for i in n:
		var a: Mob = mobs[i]
		if a.dead or a.state == "spawn":
			continue
		for j in range(i + 1, n):
			var b: Mob = mobs[j]
			if b.dead or b.state == "spawn":
				continue
			var d: Vector2 = b.position - a.position
			var min_d: float = a.radius() + b.radius()
			var l := d.length()
			if l < min_d and l > 0.01:
				var push := d / l * (min_d - l) * 0.5
				if rt.nav.walkable(a.position - push, 5):
					a.position -= push
				if rt.nav.walkable(b.position + push, 5):
					b.position += push


# --------------------------------------------------------------- picking
## The monster under a screen point.
func monster_at(p: Vector2) -> Mob:
	var best: Mob = null
	var best_d := 1.0
	for m in mobs:
		if m.dead or m.state == "spawn":
			continue
		var d := rt.stage.body_hit(p, m.position, (m.radius() + 6.0) / 32.0, m.height() / 32.0)
		if d < best_d:
			best_d = d
			best = m
	return best


# ---------------------------------------------------------- player's hits
## A swing or shot lands (called by the ZoneRuntime mid-swing).
func player_attack(from: Vector2, aim: Vector2, target: Mob) -> void:
	var sh := Game.sheet()
	var atk: Dictionary = sh.attack
	var dirv := (aim - from).normalized()
	if dirv == Vector2.ZERO:
		dirv = Vector2.DOWN
	if atk.kind == "melee":
		var reach := float(atk.range)
		for m in mobs:
			if m.dead or m.state == "spawn":
				continue
			var to: Vector2 = m.position - from
			var d := to.length()
			# +12px: a target that steps back mid-swing is still hit (monsters get the same).
			if d <= reach + m.radius() + 12.0 and (d < 10.0 or absf(dirv.angle_to(to)) <= deg_to_rad(65)):
				_hit_mob(m, sh)
		rt.stage.slash(from, dirv)
		return
	var n := 1 + int(sh.raw.get("projectiles", 0))
	for i in n:
		var a := (i - (n - 1) / 2.0) * 0.14
		shots.append({
			"pos": from, "vel": dirv.rotated(a) * (430.0 if atk.kind == "ranged" else 330.0),
			"kind": "arrow" if atk.kind == "ranged" else "bolt", "owner": "player", "life": 1.1, "splash": 0.0 if atk.kind == "ranged" else 22.0,
		})


func _roll_player_damage(sh: Dictionary) -> Array:
	var dmg := rng.randf_range(float(sh.damage[0]), float(sh.damage[1]))
	for ty in sh.adds:
		var r: Array = sh.adds[ty]
		dmg += rng.randf_range(float(r[0]), float(r[1]))
	dmg *= 1.0 + float(sh.attack.tagPct) / 100.0
	var crit := rng.randf() * 100.0 < float(sh.critChance)
	if crit:
		dmg *= 1.0 + float(sh.critDamage) / 100.0
	return [maxf(1.0, dmg), crit]


func _hit_mob(m: Mob, sh: Dictionary) -> void:
	var r := _roll_player_damage(sh)
	var dmg: float = r[0]
	var away: Vector2 = (m.position - rt.player.pos).normalized()
	m.take(dmg)
	rt.fx.number(m.position, m.height() / 32.0, dmg, r[1])
	rt.stage.burst(m.position, m.height() / 64.0, m.view.bleed, 9 if r[1] else 5, away, 3.6)
	rt.stage.splat(m.position + away * 14.0, 0.32 if not r[1] else 0.5, m.view.bleed, away)
	if r[1]:
		rt.stage.shake(0.35)
	var hero := Game.hero()
	var leech := float(sh.raw.get("lifeLeech", 0))
	if leech > 0:
		hero.life = minf(float(sh.life), float(hero.life) + dmg * leech / 100.0)
	if m.life <= 0:
		_kill(m, sh)


func _kill(m: Mob, sh: Dictionary) -> void:
	m.die()
	var away: Vector2 = (m.position - rt.player.pos).normalized()
	var big := m.radius() / 10.0
	rt.stage.splat(m.position + away * 10.0, 0.85 * big, m.view.bleed, away)
	rt.stage.burst(m.position, 0.6, m.view.bleed, 16, away, 5.0)
	rt.stage.flash(m.position, m.view.bleed, 3.0 * big)
	rt.stage.shake(0.3 * big)
	m.view.die(away)
	var hero := Game.hero()
	var xp := float(m.def.xp) * Monsters.xp_mult(level) * (3.0 if m.champion else 1.0)
	Progression.gain_xp(hero, xp, float(sh.xpGain))
	var lok := float(sh.raw.get("lifeOnKill", 0))
	if lok > 0:
		hero.life = minf(float(sh.life), float(hero.life) + lok)
	Game.save.stats.kills = int(Game.save.stats.get("kills", 0)) + 1
	var tc := "boss" if m.boss else ("champion" if m.champion else "mob")
	var drops := Loot.roll_treasure(tc, {"ilvl": clampi(level, 1, 99), "fortune": sh.fortune})
	if not drops.is_empty():
		Game.spawn_drops(drops, m.position)
	if m.boss:
		Game.save.stats.wardens = int(Game.save.stats.get("wardens", 0)) + 1
		Game.toast("The %s falls. Its hourglass cracks." % m.def.name, Palette.GOLD)
	_dirty = true


# ---------------------------------------------------------- monster hits
## A monster's blow (or projectile) reaches the hero.
func hit_player(raw: float, type: String, attacker: Mob) -> void:
	if Game.ui.dead:
		return
	var sh := Game.sheet()
	var hero := Game.hero()
	var dmg := raw
	if type == "phys":
		if float(sh.block) > 0 and rng.randf() * 100.0 < float(sh.block):
			rt.fx.float_text("Block", Color(Palette.ASH), rt.player.pos, 1.6)
			return
		var armor := float(sh.armor)
		var dr := armor / (armor + 30.0 + 12.0 * level)
		dmg *= 1.0 - minf(0.8, dr)
	else:
		var res := clampf(float(sh.res.get(type, 0)), -100.0, float(CharacterSheet.RES_CAP))
		dmg *= 1.0 - res / 100.0
	# Embers / Frostbite: part of every blow arrives again as fire / cold.
	for share in [["fireShare", "fire"], ["coldShare", "cold"]]:
		var pct := float(mods.get(share[0], 0))
		if pct > 0:
			var res := clampf(float(sh.res.get(share[1], 0)), -100.0, float(CharacterSheet.RES_CAP))
			dmg += raw * pct / 100.0 * (1.0 - res / 100.0)
	dmg = maxf(1.0, dmg - float(sh.raw.get("dmgReduce", 0)))
	hero.life = float(hero.life) - dmg
	rt.flash_hurt()
	rt.fx.number(rt.player.pos, 1.7, dmg, false, Color(Palette.DANGER))
	rt.stage.splat(rt.player.pos, 0.22, Color(Palette.BLOOD))
	var thorns := float(sh.raw.get("thorns", 0))
	if thorns > 0 and attacker != null and is_instance_valid(attacker) and not attacker.dead and attacker.def.kind == "melee":
		attacker.take(thorns)
		if attacker.life <= 0:
			_kill(attacker, sh)
	if float(hero.life) <= 0:
		_hero_died()


func _hero_died() -> void:
	var hero := Game.hero()
	hero.life = 0
	Game.save.stats.deaths = int(Game.save.stats.get("deaths", 0)) + 1
	var tier := int(exp.get("tier", 1))
	Expedition.abandon(hero)
	var line := "The Deep takes you, and your expedition with it: its boons and afflictions are gone. The others drag you back to the Refuge. You keep everything you carry."
	Game.set_ui({"dead": true, "left": "", "right": "", "overlay": "", "dialog": {
		"npcId": "", "title": "You have fallen", "sub": "%s · Tier %d" % [String(room.get("name", "")), tier], "line": line, "notes": [], "modal": true,
		"buttons": [{"text": "Back to the Refuge", "action": func(): Game.return_to_refuge()}],
	}})
	Game.commit()


# ------------------------------------------------------------ the room
func _cleared() -> void:
	if state == "cleared" or state == "looted":
		return
	state = "cleared"
	_title()
	var got := Game.room_cleared()
	if is_boss:
		Game.toast("The vault is yours. Take the hoard, then leave by the door.", Palette.GOLD)
	elif calm:
		Game.hero().life = Game.sheet().life
		Game.reset_flask()
		Game.toast("The Sanctuary's water closes your wounds.", "#6fd6ff")
	else:
		Game.toast("%s cleared!" % String(room.name), Palette.GOOD)
	var center: Vector2 = zone.get_meta("center")
	if not calm:
		chest = Prop.new()
		chest.art = "dungeon_chest"
		chest.action = "chest"
		chest.display_name = "Chest"
		chest.block = Vector2i(1, 1)
		chest.approach_dy = 0.6
		chest.position = (center + Vector2(0, 48 if is_boss else 0)).round()
		rt.things.add_child(chest)
		rt.add_prop(chest)
		rt.stage.burst(chest.position, 0.4, Color("#ffd98a"), 26, Vector2.ZERO, 4.5)
		rt.stage.flash(chest.position, Color("#ffd98a"), 5.0)
	if door:
		door.art = "door_open"
		door.action = "exit"
		door.display_name = "Leave the vault" if is_boss else "Onward (choose the next room)"
		door.approach_dy = 0.5
		rt.refresh_prop(door)
	var entry: Vector2 = zone.get_meta("entry")
	portal = Prop.new()
	portal.art = "town_portal"
	portal.action = "portal"
	portal.display_name = "Portal to the Refuge"
	portal.approach_dy = 0.4
	portal.position = (entry + Vector2(-64, 0)).round()
	rt.things.add_child(portal)
	rt.add_prop(portal)
	Game.commit()


func open_chest() -> void:
	if state != "cleared" or chest == null:
		return
	state = "looted"
	chest.art = "dungeon_chest_open"
	chest.action = "none"
	chest.display_name = ""
	rt.refresh_prop(chest)
	var sh := Game.sheet()
	var tc := "chest_boss" if is_boss else "chest"
	# The room's theme leans its chest (a Rhune Sanctum's is heavy with rhunes);
	# every 4 Threat adds another roll.
	var fortune: Dictionary = sh.fortune.duplicate(true)
	var lean: Dictionary = room.get("chest", {})
	for k in lean:
		fortune.seek[k] = float(fortune.seek.get(k, 0)) + float(lean[k])
	var drops: Array = []
	for i in 1 + int(exp.get("threat", 0)) / 4:
		drops.append_array(Loot.roll_treasure(tc, {"ilvl": clampi(level + 2, 1, 99), "fortune": fortune}))
	Game.spawn_drops(drops, chest.position)
	rt.stage.burst(chest.position, 0.6, Color("#ffd98a"), 30, Vector2.ZERO, 5.5)
	rt.stage.flash(chest.position, Color("#ffd98a"), 6.0)
	Game.save.stats.chests = int(Game.save.stats.get("chests", 0)) + 1
	Game.commit()


func take_exit() -> void:
	if state == "fight" or state == "intro":
		Game.float_text("Sealed until the room is empty.", Palette.BONE)
		return
	if exp.get("done", false):
		Game.finish_expedition()
		return
	Game.set_ui({"overlay": "map", "dialog": {}})


# ----------------------------------------------------------- projectiles
func mob_shoot(m: Mob, at: Vector2) -> void:
	var from: Vector2 = m.position
	var dirv := (at - from).normalized()
	shots.append({
		"pos": from, "vel": dirv * (250.0 if m.def.get("projectile", "arrow") == "arrow" else 190.0),
		"kind": "mob_" + String(m.def.get("projectile", "arrow")), "owner": "mob", "life": 2.2,
		"dmg": m.roll_damage(), "type": m.def.type, "src": m,
	})


func _move_shots(delta: float) -> void:
	var sh := Game.sheet() if Game.has_hero() else {}
	var ppos: Vector2 = rt.player.pos
	for i in range(shots.size() - 1, -1, -1):
		var s: Dictionary = shots[i]
		s.pos += s.vel * delta
		s.life -= delta
		# Shots travel along the floor plan, the same line the shooters'
		# line-of-sight checks, so a clear shot is never eaten by a pillar.
		var done: bool = s.life <= 0 or rt.nav.is_blocked(ZoneNav.cell_of(s.pos))
		if not done and s.owner == "player":
			for m in mobs:
				if m.dead or m.state == "spawn":
					continue
				if m.position.distance_to(s.pos) <= m.radius() + 6.0:
					done = true
					if float(s.get("splash", 0)) > 0:
						for o in mobs:
							if not o.dead and o.state != "spawn" and o.position.distance_to(s.pos) <= o.radius() + float(s.splash):
								_hit_mob(o, sh)
					else:
						_hit_mob(m, sh)
					break
		elif not done and s.owner == "mob" and not Game.ui.dead:
			if s.pos.distance_to(ppos) <= PLAYER_RADIUS + 4.0:
				done = true
				hit_player(float(s.dmg), s.type, null)
		if done:
			if s.owner == "player" or s.kind == "mob_fire":
				var c: Color = Color(Palette.BONE) if s.kind == "arrow" else Stage.SHOT_COLORS.get(s.kind, Color("#ffb35a"))
				rt.stage.burst(s.pos, 0.75, c, 7, Vector2.ZERO, 2.6)
				if s.kind != "arrow":
					rt.stage.flash(s.pos, c, 2.2)
			shots.remove_at(i)
	rt.stage.sync_shots(shots)
	_bars.queue_redraw()


## Life bars over the monsters (2D, over the stage).
class Bars extends Node2D:
	var arena: Arena

	func _draw() -> void:
		var stage := arena.rt.stage
		for m in arena.mobs:
			if not is_instance_valid(m) or m.dead or m.boss or m.state == "spawn": # the boss has the HUD's bar
				continue
			if not (m.life < m.max_life or m.hovered or m.champion):
				continue
			var w := 26.0
			var at := (stage.screen(m.position, m.height() / 32.0 + 0.22) / View.ui_scale).round()
			var r := Rect2(at - Vector2(w / 2.0, 3), Vector2(w, 3))
			draw_rect(r.grow(1.0), Color(0, 0, 0, 0.8))
			draw_rect(Rect2(r.position, Vector2(roundf(w * clampf(m.life / m.max_life, 0.0, 1.0)), 3.0)), Color(Palette.DANGER) if not m.champion else Color(Palette.MAGIC))


## A monster: walks, winds up, hits, dies. This node is only its place on the
## floor plan and its rules; `view` is its body on the stage.
class Mob extends Node2D:
	var arena: Arena
	var def: Dictionary
	var life := 1.0
	var max_life := 1.0
	var damage := [1.0, 2.0]
	var speed := 50.0
	var champion := false
	var boss := false
	var dead := false
	var gone := false
	var hovered := false
	var view: ActorView
	var state := "spawn" # spawn | chase | windup | recover | dead
	var st := 0.0
	var haste := 1.0
	var cd := 0.5
	var moving := false
	var _face_to := Vector2.DOWN

	func setup(d: Dictionary, level: int, champ: bool, mods: Dictionary = {}) -> void:
		def = d
		boss = d.get("boss", false)
		champion = champ and not boss
		# Afflictions: Hardened (life), Savage (damage), Hasted (speed), Ironclad.
		var lm := Monsters.life_mult(level) * (1.0 + float(mods.get("monsterLife", 0)) / 100.0)
		var dm := Monsters.damage_mult(level) * (1.0 + float(mods.get("monsterDamage", 0)) / 100.0)
		haste = 1.0 + float(mods.get("monsterSpeed", 0)) / 100.0
		var champ_life := 3.2 * (1.0 + float(mods.get("championLife", 0)) / 100.0)
		max_life = float(d.life) * lm * (champ_life if champion else 1.0)
		life = max_life
		damage = [float(d.damage[0]) * dm * (1.5 if champion else 1.0), float(d.damage[1]) * dm * (1.5 if champion else 1.0)]
		speed = float(d.speed) * (1.15 if champion else 1.0) * haste

	## Its body on the current stage (again after the look changes).
	func dress() -> void:
		if view and is_instance_valid(view):
			view.queue_free()
		view = arena.rt.stage.make_actor(String(def.id), "", "", 1.18 if champion else 1.0, Color("#8fa4ff") if champion else Color.WHITE)
		view.place(position)
		view.born = 0.0 if state == "spawn" else 1.0
		view.snap_facing(arena.rt.player.pos - position)

	func radius() -> float:
		return float(def.radius) * (1.2 if champion else 1.0)

	func height() -> float:
		return view.height * 32.0 if view else 48.0

	func title() -> String:
		return ("Champion " if champion else "") + String(def.name)

	func title_color() -> String:
		return Palette.GOLD if boss else (Palette.MAGIC if champion else Palette.BONE)

	func subtitle() -> String:
		return "Level %d" % arena.level if not boss else "Warden of the vault · Level %d" % arena.level

	func roll_damage() -> float:
		return randf_range(damage[0], damage[1])

	func take(dmg: float) -> void:
		life -= dmg
		view.hit(clampf(dmg / max_life, 0.0, 1.0))

	func die() -> void:
		dead = true
		state = "dead"
		st = 0.0
		hovered = false

	func _face(to: Vector2) -> void:
		if to.length() > 0.5:
			_face_to = to

	func tick(delta: float, ppos: Vector2, hero_dead: bool) -> void:
		st += delta
		cd -= delta
		moving = false
		match state:
			"spawn":
				if st >= 0.5:
					state = "chase"
			"chase":
				if not hero_dead:
					_chase(delta, ppos)
			"windup":
				_face(ppos - position)
				if st >= float(def.windup) / haste:
					_strike(ppos)
					state = "recover"
					st = 0.0
					cd = float(def.cooldown) / haste
			"recover":
				if st >= 0.25:
					state = "chase"
			"dead":
				if st > 2.2:
					gone = true
					view.queue_free()
		_show()

	func _chase(delta: float, ppos: Vector2) -> void:
		var to := ppos - position
		var dist := to.length()
		var reach := float(def.range) + Arena.PLAYER_RADIUS
		var nav: ZoneNav = arena.rt.nav
		var want := Vector2.ZERO
		if def.kind == "melee":
			if dist <= reach:
				if cd <= 0:
					state = "windup"
					st = 0.0
				_face(to)
				return
			want = to / dist
		else:
			# Archers and casters close to range and hold their ground (D2-style):
			# backing away from a melee hero only made them kite at the edge of a swing.
			var sees := nav.line_of_sight(position, ppos, 2.0)
			if dist > float(def.range) * 0.95 or not sees:
				want = to / maxf(dist, 0.01)
			elif cd <= 0:
				state = "windup"
				st = 0.0
				_face(to)
				return
		if want == Vector2.ZERO:
			return
		# Closing in: straight at the hero when the way is clear, otherwise
		# follow the room's flow field around pillars and corners.
		if want.dot(to) > 0 and not nav.line_of_sight(position, ppos):
			var wp := nav.flow_step(position)
			if wp != Vector2.INF:
				want = (wp - position).normalized()
		var step := want * speed * delta
		for a in [0.0, 0.6, -0.6, 1.2, -1.2]:
			var s := step.rotated(a)
			if nav.walkable(position + s, radius() * 0.6):
				position += s
				moving = true
				_face(s)
				return
		# Wedged: slide towards the next flow cell even if it means hugging a wall.
		var wp2 := nav.flow_step(position)
		if wp2 != Vector2.INF:
			position += (wp2 - position).normalized() * speed * delta
			moving = true

	func _strike(ppos: Vector2) -> void:
		if def.kind == "melee":
			if position.distance_to(ppos) <= float(def.range) + Arena.PLAYER_RADIUS + 12.0:
				arena.hit_player(roll_damage(), def.type, self)
		else:
			arena.mob_shoot(self, ppos)

	func _show() -> void:
		view.place(position)
		view.face(_face_to)
		view.moving = moving
		view.highlight = hovered
		view.born = clampf(st / 0.5, 0.0, 1.0) if state == "spawn" else 1.0
		view.windup = clampf(st / (float(def.windup) / haste), 0.0, 1.0) if state == "windup" else 0.0
		view.swing = 0.45 + st / 0.25 * 0.55 if state == "recover" and st < 0.25 else -1.0
