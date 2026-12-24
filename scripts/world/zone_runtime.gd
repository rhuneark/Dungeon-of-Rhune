class_name ZoneRuntime
extends Node2D
## Brings a Zone to life: walk grid from terrain/props/blockers, the player,
## NPCs, ground loot, hover/click interactions, and (in expedition rooms) the
## player's side of combat. All positions are floor positions in world px; the
## Stage (scripts/stage/) shows them in 3D and turns clicks into floor points. Input is D2-style: click or hold
## to walk; click a monster to walk into range and keep hitting it until it
## falls; Shift+click attacks where you stand; click a person or object to
## walk over and use it; click a label to pick loot up. WASD/arrows and the
## gamepad stick also move. The Arena (scripts/world/arena.gd) runs the
## monsters and resolves hits.

const TILE := 32
const PLAYER_SPEED := 135.0
const WATER := 3 # terrain index in assets/tiles/terrain.tres
const CORNERS := [
	TileSet.CELL_NEIGHBOR_TOP_LEFT_CORNER, TileSet.CELL_NEIGHBOR_TOP_RIGHT_CORNER,
	TileSet.CELL_NEIGHBOR_BOTTOM_LEFT_CORNER, TileSet.CELL_NEIGHBOR_BOTTOM_RIGHT_CORNER,
]

var zone: Zone
var nav: ZoneNav
var ground_items: GroundItems
var fx: Fx
var stage: Stage
var arena: Arena
var overlay: CanvasLayer
var things: Node2D
var decals: Node2D
var map_px := Vector2.ZERO

## {target: Dictionary, rect: Rect2, approach: Vector2, range: float, node: CanvasItem, color: String}
var hotspots: Array = []
var npcs: Array = []
var player := {
	"pos": Vector2.ZERO, "face": Vector2.UP, "path": [] as Array[Vector2], "moving": false, "anim_t": 0.0, "pending": null,
	# combat: the monster we're after, an in-place attack point, the swing in progress
	"target": null, "attack_at": null, "swing": -1.0, "swing_len": 0.5, "hit_done": false, "hurt": 0.0,
}
var player_view: ActorView
var _gear_key := ""

var _hovered = null
var _pointer_down := false
var _hold_move := false
var _repath_t := 0.0
var _cam_shift := 0.0
var _last_hover_key := ""
var _step_t := 0.0


func setup(z: Zone) -> void:
	zone = z
	decals = z.get_node("Decals")
	things = z.get_node("Things")
	var ground: TileMapLayer = z.get_node("Ground")
	var used := ground.get_used_rect()
	nav = ZoneNav.new(used.end)
	map_px = Vector2(used.end * TILE)

	# Water tiles (2+ water corners) are not walkable (terrain tilesets only; the dungeon has none).
	if ground.tile_set and ground.tile_set.get_terrain_sets_count() > 0:
		for c in ground.get_used_cells():
			var td := ground.get_cell_tile_data(c)
			if td == null:
				continue
			var water := 0
			for corner in CORNERS:
				if td.get_terrain_peering_bit(corner) == WATER:
					water += 1
			if water >= 2:
				nav.block(Rect2i(c, Vector2i.ONE))

	z.visible = false # the 2D zone is only the plan; the Stage draws it
	stage = Stage.new()
	z.add_child(stage)
	stage.setup(z, View.look)
	# Loot labels, life bars and floating text: plain 2D over the 3D picture.
	overlay = CanvasLayer.new()
	overlay.name = "Overlay"
	overlay.layer = 2
	z.add_child(overlay)
	ground_items = GroundItems.new()
	ground_items.name = "GroundItems"
	overlay.add_child(ground_items)
	ground_items.nav = nav
	ground_items.set_stage(stage)
	fx = Fx.new()
	fx.name = "Fx"
	fx.stage = stage
	overlay.add_child(fx)

	for p in _all(z, "Prop"):
		add_prop(p)
	for b in _all(z, "Blocker"):
		nav.block(b.cells())
	for sp in _all(z, "NpcSpot"):
		_add_npc(sp)
	var spawn: Node2D = zone.get_node_or_null("Spawn")
	player.pos = spawn.global_position if spawn else map_px / 2.0
	_dress_player()
	_apply_view()
	stage.set_hero(player.pos)
	stage.look_at_floor(player.pos, 0.0, true)

	View.changed.connect(_apply_view)
	View.look_changed.connect(_relook)
	Game.changed.connect(_dress_player)
	Game.drops_requested.connect(_on_drops)
	Game.float_text_requested.connect(_on_float_text)


static func _all(n: Node, cls: String) -> Array:
	var out := []
	for c in n.get_children():
		if c.get_script() and c.get_script().get_global_name() == cls:
			out.append(c)
		out.append_array(_all(c, cls))
	return out


func _apply_view() -> void:
	overlay.scale = Vector2(View.ui_scale, View.ui_scale)


## Swap the art direction in place: same room, same fight, new stage.
func _relook() -> void:
	var old := stage
	_set_hover(null)
	stage = Stage.new()
	zone.add_child(stage)
	stage.setup(zone, View.look)
	old.queue_free()
	fx.stage = stage
	ground_items.set_stage(stage)
	for p in _all(zone, "Prop"):
		stage.place_prop(p)
	for n in npcs:
		n.view = stage.make_actor("npc:" + String(n.id))
		n.view.place(n.pos)
	_gear_key = ""
	_dress_player()
	if arena:
		arena.relook()
	stage.set_hero(player.pos)
	stage.look_at_floor(player.pos, _cam_shift, true)


# ---------------------------------------------------------------- building
## Register a Prop: its footprint blocks the walk grid; with an action or a
## name it becomes a hotspot. Public: the Arena adds its chest and door later.
func add_prop(p: Prop) -> void:
	stage.place_prop(p)
	if p.block != Vector2i.ZERO:
		nav.block(p.footprint())
	if p.action == "none" and p.display_name == "":
		return
	var is_decal := p.get_parent() == decals
	hotspots.append({
		"target": {"kind": "prop", "action": p.action if p.action != "none" else "statue", "name": p.display_name if p.display_name != "" else p.art},
		"at": p.global_position,
		"approach": p.approach_point(),
		"range": (34.0 if is_decal else 30.0) if p.action != "none" else -1.0,
		"node": p,
		"color": Palette.BONE if p.action != "none" else Palette.ASH,
	})


func refresh_prop(p: Prop) -> void:
	for i in range(hotspots.size() - 1, -1, -1):
		if hotspots[i].node == p:
			hotspots.remove_at(i)
	add_prop(p)


func _add_npc(s: NpcSpot) -> void:
	var def := Npcs.get_npc(s.npc_id)
	if def.is_empty():
		return
	var at := s.global_position.round()
	var view := stage.make_actor("npc:" + s.npc_id)
	view.place(at)
	view.snap_facing(Vector2(1, 1).lerp((zone.get_meta("center", at) - at).normalized(), 0.4))
	nav.block(Rect2i(floori(at.x / TILE), floori(at.y / TILE - 0.3), 1, 1))
	npcs.append({"id": s.npc_id, "view": view, "pos": at, "home": view.facing, "facing": Vector2.ZERO})
	hotspots.append({
		"target": {"kind": "npc", "id": s.npc_id, "name": def.name},
		"at": at,
		"approach": at + Vector2(0, 22),
		"range": 44.0,
		"node": s,
		"color": Palette.BONE,
	})


## The hero as their gear shows them: weapon and off-hand in their hands, the
## colour of their light from the elements they deal, a mote per boon.
func _dress_player() -> void:
	if not Game.has_hero():
		return
	var eq: Dictionary = Game.hero().equipped
	var weapon := Figures.weapon_shape(eq.get("weapon", {}))
	var off := Figures.weapon_shape(eq.get("offhand", {}))
	var color := StageLook.essence(Game.sheet())
	var motes := StageLook.motes(Game.expedition())
	var key := str([weapon, off, color, motes])
	if key == _gear_key:
		return
	_gear_key = key
	stage.set_build(color, motes)
	var old := player_view
	player_view = stage.make_actor("player", weapon, off)
	player_view.place(player.pos)
	player_view.snap_facing(player.face)
	if old and is_instance_valid(old):
		old.queue_free()


# ------------------------------------------------------------------- input
func _is_entry(t) -> bool:
	return t is Dictionary and t.has("drop")


func _is_mob(t) -> bool:
	return t is Arena.Mob


## What is under a screen point: loot, a monster, a person or an object.
func pick(p: Vector2):
	var g = ground_items.hit(p)
	if g:
		return g
	if arena:
		var m := arena.monster_at(p)
		if m:
			return m
	var best = null
	for h in hotspots:
		var on := false
		if h.target.kind == "npc":
			on = stage.body_hit(p, h.at, 0.42, 1.6) < 1.0
		else:
			on = stage.prop_rect(h.node).has_point(p)
		# Nearest to the camera wins (it looks from the south-east).
		if on and (best == null or h.at.x + h.at.y > best.at.x + best.at.y):
			best = h
	return best


func mouse_floor() -> Vector2:
	return stage.ground(get_viewport().get_mouse_position())


func _walk_to(to: Vector2) -> void:
	player.path = nav.find_path(player.pos, to)


func _unhandled_input(event: InputEvent) -> void:
	if Game.ui.phase != "playing" or Game.ui.dead:
		return
	if event.is_action_pressed("look_ink") or event.is_action_pressed("look_tabletop"):
		View.set_look(StageLook.INK if event.is_action_pressed("look_ink") else StageLook.TABLETOP)
		Game.toast("Look: %s" % StageLook.NAMES[View.look], Palette.GOLD)
		return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			_on_pointer_down(event.shift_pressed)
		else:
			_pointer_down = false
			_hold_move = false


func _on_pointer_down(shift := false) -> void:
	_pointer_down = true
	var wp := mouse_floor()
	var target = pick(get_viewport().get_mouse_position())
	var hero := Game.hero()
	if hero.get("cursor") != null and target == null:
		Actions.drop_cursor()
		return
	if not Game.ui.dialog.is_empty():
		Game.set_ui({"dialog": {}})
	if arena and (shift or _is_mob(target)):
		# Attack: the monster (walk into range, keep at it), or in place (Shift).
		player.pending = null
		player.path = []
		_hold_move = false
		player.target = target if _is_mob(target) and not shift else null
		player.attack_at = wp if player.target == null else null
		return
	player.target = null
	player.attack_at = null
	if target != null and (_is_entry(target) or target.range >= 0):
		player.pending = target
		_hold_move = false
		_walk_to(target.pos if _is_entry(target) else target.approach)
		return
	player.pending = null
	_hold_move = true
	_repath_t = 0.0
	_walk_to(wp)


func _set_hover(h) -> void:
	if is_same(h, _hovered):
		return
	if _hovered != null and not _is_entry(_hovered) and is_instance_valid(_hovered if _is_mob(_hovered) else _hovered.node):
		_glow_target(_hovered, false)
	_hovered = h
	ground_items.set_hovered(h if _is_entry(h) else null)
	var info := {}
	if _is_mob(h):
		_glow_target(h, true)
		info = {"text": h.title(), "color": h.title_color(), "sub": h.subtitle()}
	elif h != null and not _is_entry(h):
		if h.range >= 0:
			_glow_target(h, true)
		var t: Dictionary = h.target
		match t.kind:
			"npc":
				info = {"text": t.name, "color": h.color, "sub": Npcs.get_npc(t.id).get("title", "")}
			_:
				info = {"text": t.name, "color": h.color, "sub": ""}
	var key := str(info)
	if key != _last_hover_key:
		_last_hover_key = key
		Game.set_ui({"hover_name": info})


func _glow_target(h, on: bool) -> void:
	if _is_mob(h):
		h.hovered = on
	elif h.target.kind == "npc":
		for n in npcs:
			if n.id == h.target.id:
				n.view.highlight = on
	else:
		stage.highlight_prop(h.node, on)


# ------------------------------------------------------------------ update
func _process(delta: float) -> void:
	if Game.ui.phase != "playing" or Game.ui.paused or not Game.has_hero():
		return
	delta = minf(delta, 0.05)
	if Game.ui.dead:
		_dead(delta)
		return
	var sheet := Game.sheet()
	var hero := Game.hero()
	# Life regenerates slowly (Replenish Life is per second).
	if float(sheet.lifeRegen) > 0 and float(hero.life) < float(sheet.life):
		hero.life = minf(float(sheet.life), float(hero.life) + float(sheet.lifeRegen) * delta)
	if _pointer_down and _hold_move:
		_repath_t -= delta
		if _repath_t <= 0:
			_repath_t = 0.15
			_walk_to(mouse_floor())

	var speed := PLAYER_SPEED * (1.0 + float(sheet.get("moveSpeed", 0.0)) / 100.0)
	var mv := Vector2.ZERO
	var kd := Input.get_vector("move_left", "move_right", "move_up", "move_down")
	var swinging: bool = player.swing >= 0.0
	if kd != Vector2.ZERO and not _typing():
		player.path = []
		player.pending = null
		player.target = null
		player.attack_at = null
		if not swinging:
			mv = Stage.from_keys(kd.normalized()) * speed * delta
	elif arena and (player.target != null or player.attack_at != null):
		mv = _combat(delta, speed, sheet)
	elif not player.path.is_empty() and not swinging:
		var wp: Vector2 = player.path[0]
		var d: Vector2 = wp - player.pos
		var step := speed * delta
		if d.length() <= step:
			mv = d
			player.path.pop_front()
		else:
			mv = d.normalized() * step
	if player.swing >= 0.0:
		_advance_swing(delta, sheet)
	var moving := mv.length() > 0.01
	if moving:
		if nav.walkable(player.pos + Vector2(mv.x, 0)):
			player.pos.x += mv.x
		if nav.walkable(player.pos + Vector2(0, mv.y)):
			player.pos.y += mv.y
		player.face = mv.normalized()
	player.moving = moving
	_try_interact()

	# Auto-pickup gold you walk over.
	for e in ground_items.entries:
		if e.landed and e.drop.kind == "gold" and e.pos.distance_to(player.pos) < 16:
			if _pickup(e):
				ground_items.remove(e)
			break

	_animate_player(delta, moving, speed)
	_update_npcs(delta)

	# Camera: with a side panel open, keep the hero centred in the visible half (D2).
	var ui := Game.ui
	var half := 172.0 * View.ui_scale / View.world_zoom
	var want := 0.0
	if ui.left != "":
		want -= half
	if ui.right != "":
		want += half
	_cam_shift += (want - _cam_shift) * minf(1.0, delta * 10.0)
	stage.set_hero(player.pos)
	stage.look_at_floor(player.pos, _cam_shift)

	if get_viewport().gui_get_hovered_control() == null:
		_set_hover(pick(get_viewport().get_mouse_position()))
	else:
		_set_hover(null)


func _animate_player(delta: float, moving: bool, _speed: float) -> void:
	player_view.place(player.pos)
	player_view.face(player.face)
	player_view.moving = moving
	player_view.swing = player.swing / player.swing_len if player.swing >= 0.0 else -1.0
	# Your light leaves its colour underfoot.
	_step_t -= delta
	if moving and _step_t <= 0.0 and stage.look == StageLook.INK:
		_step_t = 0.24
		stage.splat(player.pos + player.face.orthogonal() * (5.0 if randf() < 0.5 else -5.0), 0.075, stage.essence.darkened(0.35))


## Walk into range of the target and swing; returns the step to move this frame.
func _combat(delta: float, speed: float, sheet: Dictionary) -> Vector2:
	var reach: float = sheet.attack.range
	var aim: Vector2
	if player.target != null:
		var m: Arena.Mob = player.target
		if not is_instance_valid(m) or m.dead:
			player.target = null
			# Still holding the button over another monster: take that one next.
			if _pointer_down:
				var next = arena.monster_at(get_viewport().get_mouse_position())
				if next:
					player.target = next
			return Vector2.ZERO
		aim = m.position
		reach += m.radius()
		var los: bool = sheet.attack.kind == "melee" or nav.line_of_sight(player.pos, aim, 2.0)
		if player.pos.distance_to(aim) > reach or not los:
			if player.swing >= 0.0:
				return Vector2.ZERO
			_repath_t -= delta
			if _repath_t <= 0 or player.path.is_empty():
				_repath_t = 0.2
				_walk_to(aim)
			if player.path.is_empty():
				return Vector2.ZERO
			var d: Vector2 = player.path[0] - player.pos
			if d.length() <= speed * delta:
				player.path.pop_front()
				return d
			return d.normalized() * speed * delta
	else:
		aim = player.attack_at
	player.path = []
	if player.swing < 0.0:
		player.face = (aim - player.pos).normalized()
		player.swing = 0.0
		player.hit_done = false
		player.swing_len = maxf(0.22, 1.0 / maxf(0.2, float(sheet.attacksPerSec)))
	return Vector2.ZERO


func _advance_swing(delta: float, sheet: Dictionary) -> void:
	player.swing += delta
	if not player.hit_done and player.swing >= player.swing_len * 0.55:
		player.hit_done = true
		var aim: Vector2
		if player.target != null and is_instance_valid(player.target):
			aim = player.target.position
		elif player.attack_at != null:
			aim = player.attack_at
		else:
			aim = player.pos + player.face * 40.0
		arena.player_attack(player.pos, aim, player.target if player.target != null and is_instance_valid(player.target) else null)
	if player.swing >= player.swing_len:
		player.swing = -1.0
		# In-place attacks repeat while the button is held.
		if player.attack_at != null and not _pointer_down:
			player.attack_at = null
		elif player.attack_at != null:
			player.attack_at = mouse_floor()


## Called by the Arena when a monster lands a hit.
func flash_hurt() -> void:
	player_view.hit(0.5)
	stage.shake(0.7)


func _dead(_delta: float) -> void:
	if player_view.dead_t < 0.0:
		player_view.die(-player.face)
		stage.splat(player.pos, 1.3, Color(Palette.BLOOD))
	_set_hover(null)


func _typing() -> bool:
	var f := get_viewport().gui_get_focus_owner()
	return f is LineEdit or f is TextEdit


func _try_interact() -> void:
	var t = player.pending
	if t == null:
		return
	if _is_entry(t):
		if t.pos.distance_to(player.pos) <= 26:
			player.pending = null
			player.path = []
			if t in ground_items.entries and _pickup(t):
				ground_items.remove(t)
		return
	var d: float = t.approach.distance_to(player.pos)
	if d <= t.range or (player.path.is_empty() and d <= t.range * 2.2):
		player.pending = null
		player.path = []
		var target: Dictionary = t.target
		if target.kind == "npc":
			for n in npcs:
				if n.id == target.id:
					n.facing = player.pos - n.pos
		player.face = (t.at - player.pos).normalized()
		Interact.on_world_interact(target)


func _pickup(e: Dictionary) -> bool:
	var hero := Game.hero()
	if e.drop.kind == "gold":
		hero.gold = int(hero.gold) + int(e.drop.amount)
		Game.commit()
		return true
	return Actions.pick_up(e.drop.item)


func _update_npcs(_delta: float) -> void:
	var talking: String = Game.ui.dialog.get("npcId", "") if not Game.ui.dialog.is_empty() else ""
	for n in npcs:
		if talking != n.id:
			n.facing = Vector2.ZERO
		n.view.face(n.facing if n.facing != Vector2.ZERO else n.home)


# ------------------------------------------------------------- the bridge
func _on_drops(drops: Array, origin: Variant) -> void:
	ground_items.spawn(drops, origin if origin is Vector2 else player.pos)


func _on_float_text(text: String, color: String, at: Variant) -> void:
	fx.float_text(text, Color(color), at if at is Vector2 else player.pos, 1.8)
