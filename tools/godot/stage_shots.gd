extends Node
## A posed fight in one room, for judging the look: every monster kind, a few
## kills, projectiles, loot of every tier. Shoots the fight, then the loot, then
## the near wall (does the camera see past it?). Run via run.gd:
##   ... -- res://tools/godot/stage_shots.gd <out_dir> [look: 0 ink, 1 tabletop] [room type]

var frame := 0
var out := "/tmp"
var type := "rhune_sanctum"
var rt: ZoneRuntime
var steps: Array = []


func _ready() -> void:
	var a: Array = get_meta("args", [])
	out = a[0]
	if a.size() > 1:
		View.look = int(a[1])
	if a.size() > 2:
		type = a[2]
	View.pref_quality = 2
	SaveIO.dir = "user://stage_shot_saves"
	steps = [
		[40, func():
			SaveIO.wipe_save()
			var h := HeroData.new_hero("Tester")
			Game.save.hero = h
			h.expedition = Expedition.generate(2, 77)
			var id: String = Expedition.options(h.expedition)[0]
			h.expedition.nodes[id].type = type
			h.expedition.at = id
			h.expedition.boons = {"rhune_resonance": 1, "whetstone": 1, "midas": 1}
			Game.set_ui({"location": "room", "room": id})
			Game.set_ui({"phase": "playing"})],
		[46, func(): _fight()],
		[62, func(): _hits()],
		[66, func(): _shot("fight")],
		[67, func(): _loot()],
		[90, func(): _shot("loot")],
		[91, func():
			rt.player.pos = rt.zone.get_meta("entry") + Vector2(0, 20)
			rt.stage.set_hero(rt.player.pos)
			rt.stage.look_at_floor(rt.player.pos, 0.0, true)],
		[96, func(): _shot("near_wall")],
		[97, func(): get_tree().quit()],
	]


func _fight() -> void:
	rt = _find(get_tree().root, "ZoneRuntime")
	var a := Arena.current
	a.waves = []
	a.state = "posed"
	rt.player.pos = rt.zone.get_meta("center") + Vector2(0, 40)
	rt.stage.set_hero(rt.player.pos)
	rt.stage.look_at_floor(rt.player.pos, 0.0, true)
	rt.player.face = Vector2(-1, -0.4).normalized()
	var at := 0
	for k in ["skeleton", "ghoul", "archer", "brute", "cultist", "wraith", "skeleton", "ghoul", "ghoul", "skeleton"]:
		var d := Vector2.from_angle(TAU * at / 10.0 + 0.3) * (58.0 if at > 5 else 125.0 + 25.0 * (at % 2))
		a._spawn(k, rt.player.pos + d, at == 0)
		at += 1
	a._spawn("warden", rt.player.pos + Vector2(-190, -60), false)
	for m in a.mobs:
		m.speed = 0.0
		m.damage = [0.0, 0.0]
		m.life *= 4.0
		m.max_life *= 4.0


func _hits() -> void:
	var a := Arena.current
	for i in a.mobs.size():
		var m: Arena.Mob = a.mobs[i]
		if i in [6, 7, 8]:
			m.life = 0
			a._kill(m, Game.sheet())
		elif i in [1, 9]:
			a._hit_mob(m, Game.sheet())
	rt.player.swing = 0.25
	rt.player.swing_len = 0.6
	rt.player.hit_done = true
	rt.stage.slash(rt.player.pos, rt.player.face)
	a.shots.append({"pos": rt.player.pos + Vector2(60, -60), "vel": Vector2(-60, 10), "kind": "mob_fire", "owner": "mob", "life": 2.0, "dmg": 0.0, "type": "fire"})
	a.shots.append({"pos": rt.player.pos + Vector2(-50, 40), "vel": Vector2(60, 10), "kind": "bolt", "owner": "player", "life": 2.0})


func _loot() -> void:
	for m in Arena.current.mobs:
		m.view.queue_free()
		m.queue_free()
	Arena.current.mobs.clear()
	var i := 0
	for q in ["crude", "normal", "magic", "rare", "unique"]:
		var it := ItemGen.create_item("ring" if q != "crude" and q != "normal" else "cap", {"ilvl": 20, "quality": q})
		rt.ground_items.add({"kind": "item", "item": it}, rt.player.pos + Vector2(-100 + i * 48, -70 + i * 12))
		i += 1
	rt.ground_items.add({"kind": "gold", "amount": 55}, rt.player.pos + Vector2(40, 60))


func _find(n: Node, cls: String) -> Node:
	for c in n.get_children():
		if c.get_script() and c.get_script().get_global_name() == cls:
			return c
		var r := _find(c, cls)
		if r:
			return r
	return null


func _shot(n: String) -> void:
	get_viewport().get_texture().get_image().save_png("%s/%s.png" % [out, n])
	print("SHOT %s (%d draw calls, %dk triangles)" % [n, RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME) / 1000])


func _process(_d: float) -> void:
	frame += 1
	while not steps.is_empty() and frame >= steps[0][0]:
		var s = steps.pop_front()
		s[1].call()
