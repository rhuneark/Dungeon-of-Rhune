class_name StageEnv
## The room itself in 3D, from the same grid the rules walk on (ArenaBuilder):
## floor, walls tall at the back and broken low in front of the camera, and
## what lies beyond: a drowned abyss (ink) or the table it all stands on.

const CHUNK := 7 # tiles; keeps each mesh under the 8-lights-per-mesh limit


static func build(stage: Stage, zone: Zone) -> void:
	var g: Array = zone.get_meta("grid")
	var horde := stage.look == StageLook.HORDE
	var tabletop := stage.look == StageLook.TABLETOP
	var st := StageLook.style(stage.look)
	var rng := RandomNumberGenerator.new()
	rng.seed = hash(zone.name)
	var H := g.size()
	var W: int = g[0].size()
	var heights := {}
	for y in H:
		for x in W:
			if g[y][x] == ArenaBuilder.WALL:
				heights[Vector2i(x, y)] = _wall_height(g, x, y, st, rng, tabletop)
	for cy in range(0, H, CHUNK):
		for cx in range(0, W, CHUNK):
			var fl := Sculpt.new(Sculpt.FLOOR)
			var wl := Sculpt.new(Sculpt.STONE)
			for y in range(cy, mini(H, cy + CHUNK)):
				for x in range(cx, mini(W, cx + CHUNK)):
					if g[y][x] == ArenaBuilder.FLOOR:
						if horde: # flagstones, two squares wide
							if (x % 2 == 0 and y % 2 == 0) or _k(g, x - x % 2, y - y % 2) != ArenaBuilder.FLOOR:
								var one := _k(g, x - x % 2, y - y % 2) != ArenaBuilder.FLOOR
								var tile: String = ["kit_tile_brick_b_large", "kit_tile_brick_b_large", "kit_tile_brick_b_large", "kit_tile_brick_b_large_cracked_a", "kit_tile_brick_b_large_cracked_a", "kit_tile_brick_b_large_cracked_b", "kit_tile_brick_a_large"][rng.randi() % 7] if not one else "kit_tile_brick_b_large"
								var b: AABB = Cast.bake("room/" + tile).box
								var w := 1.0 if one else 2.0
								fl.model(tile, Vector3(x + w / 2.0, -0.3, y + w / 2.0), Vector3(w / b.size.x, 0.3 / b.size.y, w / b.size.z), (rng.randi() % 4) * PI / 2.0, Color.WHITE, false)
							continue
						fl.quad(Vector3(x, 0, y), Vector3(x + 1, 0, y), Vector3(x + 1, 0, y + 1), Vector3(x, 0, y + 1), st.floor)
					elif g[y][x] == ArenaBuilder.WALL:
						if horde:
							RoomKit.wall(wl, heights, x, y, float(st.low), _k(g, x, y + 1) == ArenaBuilder.FLOOR, _k(g, x + 1, y) == ArenaBuilder.FLOOR)
						else:
							_wall(wl, g, heights, x, y, st, rng, tabletop)
			stage.add_mesh(fl, false)
			stage.add_mesh(wl, true)
			for y in range(cy, mini(H, cy + CHUNK)):
				for x in range(cx, mini(W, cx + CHUNK)):
					if _island(g, x, y):
						_monument(stage, x, y, st, rng, tabletop)
	_wall_lights(stage, g, heights, st, rng)
	if tabletop:
		_table(stage, W, H, st)
	else:
		_abyss(stage, W, H, st, rng)


static func _k(g: Array, x: int, y: int) -> int:
	return ArenaBuilder._kind(g, x, y)


## The middle of a free-standing 3x3 block of stone (the court's cover).
static func _island(g: Array, x: int, y: int) -> bool:
	for dy in range(-2, 3):
		for dx in range(-2, 3):
			var want: int = ArenaBuilder.WALL if maxi(absi(dx), absi(dy)) < 2 else ArenaBuilder.FLOOR
			if _k(g, x + dx, y + dy) != want:
				return false
	return true


## What stands on it: a cluster of broken columns.
static func _monument(stage: Stage, x: int, y: int, st: Dictionary, rng: RandomNumberGenerator, tabletop: bool) -> void:
	var s := Sculpt.new(Sculpt.STONE)
	var c := Vector3(x + 0.5, float(st.low), y + 0.5)
	s.box(c - Vector3(0, 0.1, 0), Vector3(2.3, 0.35, 2.3), st.stone, 0.9)
	if StageLook.modelled(stage.look):
		for i in 4:
			var at := c + Vector3(0.62 if i % 2 else -0.62, 0.2, 0.62 if i > 1 else -0.62)
			s.fit("kit_pillar" if i == 0 else "kit_pillar_broken", at, [2.7, 1.7, 1.9, 1.2][i], i * PI / 2.0, Color.WHITE, true)
		stage.add_mesh(s, true)
		return
	for i in 4:
		var at := c + Vector3(0.62 if i % 2 else -0.62, 0.2, 0.62 if i > 1 else -0.62)
		var h: float = [2.6, 1.7, 1.5, 0.7][i] * rng.randf_range(0.8, 1.1)
		s.lathe(at, [Vector2(0.46, 0), Vector2(0.44, 0.14), Vector2(0.34, 0.24), Vector2(0.3, h), Vector2(0.24, h + 0.05), Vector2(0.0, h - 0.12)], st.stone, 9)
		for k in 3: # splintered tops
			var a := rng.randf() * TAU
			s.spike(at + Vector3(cos(a) * 0.16, h - 0.1, sin(a) * 0.16), at + Vector3(cos(a) * 0.24, h + rng.randf_range(0.15, 0.45), sin(a) * 0.24), 0.14, st.stone, 4)
	if not tabletop:
		for k in 5:
			var a := rng.randf() * TAU
			s.turn(Basis(Vector3.UP, a), c + Vector3(cos(a) * 1.15, -0.05, sin(a) * 1.15)).box(Vector3.ZERO, Vector3(0.36, 0.26, 0.3), st.stone, 0.75).reset()
	stage.add_mesh(s, true)


## The camera looks from the south-east: a wall is tall only if nothing you
## walk on hides behind it.
static func _wall_height(g: Array, x: int, y: int, st: Dictionary, rng: RandomNumberGenerator, tabletop: bool) -> float:
	var hides := false
	for d in range(1, 5):
		for o in [Vector2i(-d, -d), Vector2i(-d, -d + 1), Vector2i(-d + 1, -d), Vector2i(-d, 0), Vector2i(0, -d)]:
			if (o.x == 0 or o.y == 0) and d > 2:
				continue
			if _k(g, x + o.x, y + o.y) == ArenaBuilder.FLOOR:
				hides = true
	if hides:
		return float(st.low)
	if tabletop:
		return float(st.tall) + (0.32 if (x + y) % 2 == 0 else 0.0) # crenellations
	# Ink: long level runs with a clean step now and then, not rubble.
	return float(st.tall) * [1.0, 1.0, 0.88, 1.0, 0.94][absi((x / 4) * 3 + (y / 4) * 7) % 5]


static func _wall(s: Sculpt, g: Array, heights: Dictionary, x: int, y: int, st: Dictionary, rng: RandomNumberGenerator, tabletop: bool) -> void:
	var h: float = heights[Vector2i(x, y)]
	var foot := -0.55 if tabletop else -9.0
	var col: Color = st.stone
	s.quad(Vector3(x, h, y), Vector3(x + 1, h, y), Vector3(x + 1, h, y + 1), Vector3(x, h, y + 1), col)
	for d in [Vector2i(0, 1), Vector2i(1, 0), Vector2i(0, -1), Vector2i(-1, 0)]:
		var n := Vector2i(x + d.x, y + d.y)
		var k := _k(g, n.x, n.y)
		var base: float = 0.0 if k == ArenaBuilder.FLOOR else (float(heights[n]) if k == ArenaBuilder.WALL else foot)
		if base >= h - 0.001:
			continue
		_face(s, x, y, d, base, h, col)
	# Buttresses along the tall faces, where the room can see them.
	if h > 1.4 and _k(g, x, y + 1) == ArenaBuilder.FLOOR and x % 6 == 1:
		s.box(Vector3(x + 0.5, 0, y + 1.02), Vector3(0.62, h * 0.94, 0.42), col, 0.86)
		s.box(Vector3(x + 0.5, 0, y + 1.04), Vector3(0.8, 0.4, 0.6), col, 0.88)
	if h > 1.4 and _k(g, x + 1, y) == ArenaBuilder.FLOOR and y % 6 == 1:
		s.box(Vector3(x + 1.02, 0, y + 0.5), Vector3(0.42, h * 0.94, 0.62), col, 0.86)
		s.box(Vector3(x + 1.04, 0, y + 0.5), Vector3(0.6, 0.4, 0.8), col, 0.88)
	if not tabletop and h < 1.2 and rng.randf() < 0.07: # loose blocks on the broken lip
		s.turn(Basis(Vector3.UP, rng.randf() * TAU), Vector3(x + rng.randf_range(0.25, 0.75), h, y + rng.randf_range(0.25, 0.75)))
		s.box(Vector3.ZERO, Vector3(rng.randf_range(0.2, 0.5), rng.randf_range(0.12, 0.4), rng.randf_range(0.2, 0.45)), col, 0.85)
		s.reset()


static func _face(s: Sculpt, x: int, y: int, d: Vector2i, lo: float, hi: float, col: Color) -> void:
	var a: Vector3
	var b: Vector3
	match d:
		Vector2i(0, 1): a = Vector3(x, 0, y + 1); b = Vector3(x + 1, 0, y + 1)
		Vector2i(1, 0): a = Vector3(x + 1, 0, y + 1); b = Vector3(x + 1, 0, y)
		Vector2i(0, -1): a = Vector3(x + 1, 0, y); b = Vector3(x, 0, y)
		_: a = Vector3(x, 0, y); b = Vector3(x, 0, y + 1)
	var up := Vector3.UP
	s.quad(a + up * hi, b + up * hi, b + up * lo, a + up * lo, col)


## The room data only hangs things on north walls; the west walls face the
## camera too, so give them torches.
static func _wall_lights(stage: Stage, g: Array, heights: Dictionary, _st: Dictionary, _rng: RandomNumberGenerator) -> void:
	for c in heights:
		if c.y % 6 == 4 and heights[c] > 1.8 and _k(g, c.x + 1, c.y) == ArenaBuilder.FLOOR:
			stage.furnish("wall_torch", Vector3(c.x + 1, 0, c.y + 0.5), PI / 2.0)


## Drowned spires standing in the dark around the ruin.
static func _abyss(stage: Stage, W: int, H: int, st: Dictionary, rng: RandomNumberGenerator) -> void:
	var s := Sculpt.new(Sculpt.STONE)
	for i in 34:
		var a := TAU * i / 34.0 + rng.randf() * 0.15
		var at := Vector3(W / 2.0 + cos(a) * (W * 0.62 + rng.randf() * 9.0), 0, H / 2.0 + sin(a) * (H * 0.66 + rng.randf() * 9.0))
		var top := rng.randf_range(-3.6, -1.2)
		var r := rng.randf_range(0.6, 1.7)
		s.turn(Basis(Vector3.UP, rng.randf() * TAU), at)
		s.box(Vector3(0, -13, 0), Vector3(r, 13 + top, r), st.stone, 0.7)
		if rng.randf() < 0.5:
			s.box(Vector3(r * 0.4, -13, r * 0.3), Vector3(r * 0.7, 11.5 + top, r * 0.7), st.stone, 0.6)
	s.reset()
	stage.add_mesh(s, false)


## The table: everything on it is domestic-sized, which makes the room tiny.
static func _table(stage: Stage, W: int, H: int, st: Dictionary) -> void:
	var T := -0.55
	var b := Sculpt.new(Sculpt.WOOD)
	for zy in range(-28, H + 28, 14):
		for zx in range(-28, W + 28, 14):
			b.quad(Vector3(zx, T, zy), Vector3(zx + 14, T, zy), Vector3(zx + 14, T, zy + 14), Vector3(zx, T, zy + 14), Color("#7a4722"))
	stage.add_mesh(b, false)
	var s := Sculpt.new(Sculpt.BODY)
	# The candle, dripping, just off the board's left edge.
	var c := Stage.CANDLE
	var wax := Color("#f2e4c0")
	s.lathe(Vector3(c.x, T, c.z), [Vector2(3.2, 0), Vector2(3.4, 0.4), Vector2(3.0, 0.7), Vector2(2.0, 0.6), Vector2(2.0, 1.4)], Color("#c99a35"), 24)
	s.lathe(Vector3(c.x, T, c.z), [Vector2(1.9, 0.8), Vector2(1.75, 7.0), Vector2(1.65, 11.0), Vector2(1.4, 11.2), Vector2(0, 10.8)], wax, 20)
	# Dice.
	for d in [[W + 2.5, 11.0, 1.5, "#b91c1c"], [W + 5.2, 15.5, 1.2, "#1d4ed8"], [9.0, H + 2.4, 1.4, "#15803d"], [-3.0, 11.0, 1.1, "#7a3fa8"]]:
		_d20(s, Vector3(d[0], T, d[1]), d[2], Color(d[3]))
	# Coins in short stacks.
	var rng := RandomNumberGenerator.new()
	rng.seed = 5
	for i in 16:
		var x := W * 0.55 + rng.randf() * 11.0
		var z := H - 1.0 + rng.randf() * 7.0
		for k in rng.randi_range(1, 5):
			s.lathe(Vector3(x + rng.randf() * 0.15, T + k * 0.2 - 0.2, z + rng.randf() * 0.15), [Vector2(0.78, 0), Vector2(0.82, 0.04), Vector2(0.82, 0.15), Vector2(0.75, 0.19), Vector2(0, 0.17)], Color("#d9a63a"), 18)
	# A pencil, rulebooks, a mug.
	s.limb(Vector3(W + 1.0, T + 0.33, 19), Vector3(W + 9.5, T + 0.33, 25), 0.34, 0.34, Color("#eab308"), 6)
	s.limb(Vector3(W + 1.0, T + 0.33, 19), Vector3(W + 0.0, T + 0.33, 18.3), 0.34, 0.03, Color("#f0d9b0"), 6)
	s.turn(Basis(Vector3.UP, 0.14), Vector3(W * 0.66, T, -7.5)).box(Vector3.ZERO, Vector3(12, 1.4, 8), Color("#7f1d1d")).box(Vector3(0.1, 0.18, 0.1), Vector3(12.0, 1.02, 7.9), Color("#e8dcc0"))
	s.turn(Basis(Vector3.UP, -0.2), Vector3(W * 0.68, T + 1.4, -7.8)).box(Vector3.ZERO, Vector3(10, 1.2, 7), Color("#1e3a5f")).reset()
	s.lathe(Vector3(1.0, T, -5.5), [Vector2(2.8, 0), Vector2(3.0, 0.5), Vector2(2.9, 5.6), Vector2(3.1, 5.9), Vector2(2.6, 5.9), Vector2(2.5, 4.8), Vector2(0, 4.7)], Color("#8aa0a8"), 24)
	stage.add_mesh(s, true)
	stage.add_flame(Vector3(c.x, T + 11.0, c.z), 3.4)


static func _d20(s: Sculpt, at: Vector3, r: float, col: Color) -> void:
	# Icosahedron: two caps and a belt.
	var up: Array = []
	var dn: Array = []
	for i in 5:
		up.append(at + Vector3(cos(TAU * i / 5.0) * 0.894, 1.447, sin(TAU * i / 5.0) * 0.894) * r)
		dn.append(at + Vector3(cos(TAU * (i + 0.5) / 5.0) * 0.894, 0.553, sin(TAU * (i + 0.5) / 5.0) * 0.894) * r)
	var top := at + Vector3(0, 2, 0) * r
	var bot := at
	for i in 5:
		var j := (i + 1) % 5
		s.quad(top, up[i], up[j], top, col.lightened(0.12))
		s.quad(up[i], dn[i], up[j], up[i], col)
		s.quad(dn[i], dn[j], up[j], dn[i], col.darkened(0.1))
		s.quad(bot, dn[j], dn[i], bot, col.darkened(0.3))
