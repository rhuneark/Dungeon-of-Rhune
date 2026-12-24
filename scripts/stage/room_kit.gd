class_name RoomKit
## Props and masonry from the artist-made room packs (assets/models/room), for
## the looks that use them. Same output as StageProps.build; returns false for
## anything still sculpted there.

const SKULL := Color(1.5, 1.45, 1.35)


static func prop(art: String, o: Dictionary, st: Dictionary) -> bool:
	var s: Sculpt = o.solid
	var z := Vector3.ZERO
	match art:
		"wall_torch":
			s.kind(Sculpt.BODY).fit("kit_torch_wall", Vector3(0, 1.2, 0.2), 0.9, 0.0, Color.WHITE, true, false)
			o.flames = [[Vector3(0, 1.95, 0.32), 0.6]]
			o.light = [Vector3(0, 1.9, 0.8), StageProps.FIRE, 3.2, 6.5]
		"wall_banner":
			s.kind(Sculpt.BODY).fit("banner_wall", Vector3(0, 0.75, 0.14), 1.9, 0.0, Color.WHITE, true, false)
		"wall_shield":
			s.kind(Sculpt.BODY).fit("sword_wall_mount", Vector3(0, 1.0, 0.14), 1.3, 0.0, Color.WHITE, false, false)
		"wall_shelf":
			s.kind(Sculpt.WOOD).fit("kit_bookcase_filled", Vector3(0, 0, 0.26), 2.0, 0.0, Color.WHITE, true, false)
		"wall_skulls":
			s.kind(Sculpt.STONE).box(Vector3(0, 0.55, 0.16), Vector3(1.5, 0.12, 0.34), st.stone)
			s.kind(Sculpt.BODY)
			for r in 3:
				for k in 4 - r:
					s.fit("skull", Vector3((k - (3 - r) / 2.0) * 0.33, 0.67 + r * 0.26, 0.17), 0.36, 0.25 * ((k * 5 + r) % 3 - 1), SKULL, false, false)
		"weapon_rack":
			s.kind(Sculpt.WOOD).fit("kit_weapon_rack", z, 1.3, 0.0, Color.WHITE, false, false)
			var arms := ["sword_1handed", "axe_1handed", "spear", "sword_2handed"]
			for i in 4:
				s.kind(Sculpt.BODY).turn(Basis(Vector3.RIGHT, -0.18), Vector3(-0.42 + i * 0.28, 0.12, 0.3)).fit("../gear/" + arms[i], z, [0.95, 0.95, 1.7, 1.35][i], 0.0, Color.WHITE, true, false).reset()
		"statue":
			s.kind(Sculpt.STONE).fit("pedestal", z, 0.75, 0.0, Color.WHITE, true)
			var c := Cast.bake("room/kit_character_knight")
			var k: float = 1.65 / c.box.size.y
			for p in c.parts: # a knight, cut from the same stone
				for i in p[0].size():
					var l: float = 0.45 + p[2][i].get_luminance() * 0.4
					s.st.set_color(Color(l, l, l, 0.0))
					s.st.set_uv(Vector2(Sculpt.STONE, 0))
					s.st.set_normal(p[1][i])
					s.st.add_vertex((p[0][i] - Vector3(c.box.get_center().x, c.box.position.y, c.box.get_center().z)) * k + Vector3(0, 0.75, 0))
					s.count += 1
		"reliquary":
			s.kind(Sculpt.STONE).fit("pedestal", z, 0.8, 0.0, Color.WHITE, true)
			s.kind(Sculpt.RUNE).lit(1.0).lathe(Vector3(0, 0.95, 0), [Vector2(0, 0), Vector2(0.16, 0.24), Vector2(0, 0.58)], StageProps.GOLD, 6).lit(0.0)
			o.light = [Vector3(0, 1.3, 0.6), StageProps.GOLD, 1.2, 3.8]
		"dungeon_chest", "dungeon_chest_open":
			var open := art.ends_with("open")
			s.kind(Sculpt.WOOD).fit("chest_with_gold" if open else "chest", z, 1.15, 0.0, Color.WHITE, false, false)
			o.light = [Vector3(0, 1.0, 0.3), StageProps.GOLD, 2.0, 4.5]
			o.bright = open
		"gold_pile":
			s.kind(Sculpt.BODY).fit("kit_coins_large", Vector3(-0.15, 0, -0.1), 0.8, 0.3, Color.WHITE, false, false).fit("kit_coins_large", Vector3(0.3, 0, 0.25), 0.55, 2.0, Color.WHITE, false, false)
			o.light = [Vector3(0, 0.7, 0), StageProps.GOLD, 0.8, 2.6]
		"skull_pile":
			s.kind(Sculpt.BODY)
			for r in 3:
				for k in [6, 4, 1][r]:
					var a: float = TAU * k / float([6, 4, 1][r]) + r
					var d: float = [0.42, 0.22, 0.0][r]
					s.fit("skull", Vector3(cos(a) * d, r * 0.22, sin(a) * d), 0.4, a * 1.7, SKULL, false, false)
		"bones":
			s.kind(Sculpt.BODY).fit("skull", Vector3(0.12, 0, -0.04), 0.34, 0.7, SKULL, false, false)
			for k in 5:
				var a := k * 1.9
				var p := Vector3(cos(a) * 0.28, 0.05, sin(a) * 0.24)
				s.limb(p, p + Vector3(cos(a * 2.3) * 0.32, 0.03, sin(a * 2.3) * 0.32), 0.04, 0.035, StageProps.BONE, 5)
		"rubble":
			s.kind(Sculpt.STONE).fit("bricks", z, 0.95, 0.4, Color(1.5, 1.5, 1.5))
		"pillar":
			s.kind(Sculpt.STONE).fit("kit_pillar", z, 2.3, 0.0, Color.WHITE, true)
		"map_table":
			s.kind(Sculpt.WOOD).fit("table_big", z, 2.0, PI / 2.0, Color.WHITE, false, false)
			var top: float = 2.0 / 2.0 * 0.52
			s.kind(Sculpt.BODY).box(Vector3(0, top + 0.02, 0), Vector3(1.3, 0.02, 0.6), Color("#e0cfa0"))
			o.flames = [[Vector3(0.78, top + 0.15, -0.2), 0.24]]
			o.light = [Vector3(0.5, 1.5, 0.1), Color("#ffc98a"), 1.3, 4.2]
		"crates":
			s.kind(Sculpt.WOOD).fit("crate", Vector3(-0.2, 0, 0), 0.7, 0.0, Color.WHITE, false, false).fit("crate", Vector3(0.42, 0, 0.2), 0.48, 0.4, Color.WHITE, false, false).fit("crate", Vector3(-0.16, 0.66, 0), 0.5, -0.3, Color.WHITE, false, false)
		"barrel":
			s.kind(Sculpt.WOOD).fit("barrel", z, 0.85, 0.0, Color.WHITE, true, false)
		_:
			return false
	return true


## Horde rooms: every wall square is a cut block; tall runs get a dressed brick
## face with a column now and then.
static func wall(s: Sculpt, heights: Dictionary, x: int, y: int, low: float, open_s: bool, open_e: bool) -> void:
	var h: float = heights[Vector2i(x, y)]
	var mid := Vector3(x + 0.5, 0, y + 0.5)
	if h <= low + 0.01:
		var b := Cast.bake("room/kit_tile_brick_a_small")
		s.model("kit_tile_brick_a_small", mid - Vector3(0, 0.05, 0), Vector3(1.0, low + 0.05, 1.0) / b.box.size)
		s.box(mid + Vector3(0, -4.0, 0), Vector3(1, 4.0, 1), Color("#6a667c"))
		return
	s.box(mid, Vector3(1, h, 1), Color("#5a566c"))
	var size: Vector3 = Cast.bake("room/kit_wall").box.size
	var name := "kit_wall_broken" if (x * 7 + y * 13) % 11 == 0 else "kit_wall"
	# One piece covers two squares.
	if open_s and x % 2 == 0:
		s.model(name, Vector3(x + 1.0, 0, y + 0.86), Vector3(2.0 / size.x, h / size.y, 0.62 / size.z))
	if open_e and y % 2 == 0:
		s.model(name, Vector3(x + 0.86, 0, y + 1.0), Vector3(2.0 / size.x, h / size.y, 0.62 / size.z), PI / 2.0)
	if open_s and x % 6 == 1:
		s.fit("kit_pillar", Vector3(x + 0.5, 0, y + 1.1), h * 1.06, 0.0, Color.WHITE, true)
	if open_e and y % 6 == 1:
		s.fit("kit_pillar", Vector3(x + 1.1, 0, y + 0.5), h * 1.06, 0.0, Color.WHITE, true)
