class_name StageProps
## The furniture of the Deep, one sculpt per Prop art id. Ground props stand on
## their origin; `wall_*` hang on a wall face behind them (z = 0 is the wall,
## +z is into the room).
##
## build() → {solid: Sculpt, flames: [[pos, size]], light: [pos, color, energy,
## range] or [], glows: [[shape, pos, size, color, strength, flat]], bright}

const IRON := Color("#4c5060")
const BONE := Color("#d8ccae")
const GOLD := Color("#e8b040")
const FIRE := Color("#ff8a35")
const COLD := Color("#6fd6ff")


static func build(art: String, look: int, tint := Color.WHITE) -> Dictionary:
	var st := StageLook.style(look)
	var stone: Color = st.stone
	var wood: Color = st.wood
	var s := Sculpt.new(Sculpt.STONE)
	var o := {"solid": s, "flames": [], "light": [], "glows": []}
	if StageLook.modelled(look) and RoomKit.prop(art, o, st):
		return o
	match art:
		"brazier":
			for k in 3:
				var a := TAU * k / 3.0 + 0.4
				s.kind(Sculpt.BODY).limb(Vector3(cos(a) * 0.32, 0.0, sin(a) * 0.32), Vector3(cos(a) * 0.12, 0.62, sin(a) * 0.12), 0.035, 0.04, IRON, 6)
			s.lathe(Vector3(0, 0.55, 0), [Vector2(0.08, 0), Vector2(0.3, 0.14), Vector2(0.38, 0.3), Vector2(0.33, 0.31), Vector2(0.22, 0.2), Vector2(0, 0.18)], IRON, 12)
			s.lit(1.0).ball(Vector3(0, 0.78, 0), Vector3(0.24, 0.07, 0.24), FIRE, 8, 4)
			o.flames = [[Vector3(0, 0.76, 0), 0.85]]
			o.light = [Vector3(0, 1.35, 0), FIRE, 2.0, 6.5]
		"campfire":
			for k in 9:
				var a := TAU * k / 9.0
				s.box(Vector3(cos(a) * 0.44, 0, sin(a) * 0.44), Vector3(0.22, 0.16 + 0.05 * (k % 3), 0.2), stone, 0.75)
			for k in 4:
				var a := TAU * k / 4.0 + 0.3
				s.kind(Sculpt.WOOD).limb(Vector3(cos(a) * 0.36, 0.06, sin(a) * 0.36), Vector3(cos(a + 2.6) * 0.1, 0.34, sin(a + 2.6) * 0.1), 0.055, 0.045, wood, 6)
			s.kind(Sculpt.BODY).lit(1.0).ball(Vector3(0, 0.1, 0), Vector3(0.26, 0.08, 0.26), FIRE, 8, 4)
			o.flames = [[Vector3(0, 0.1, 0), 1.25], [Vector3(0.14, 0.06, 0.1), 0.7]]
			o.light = [Vector3(0, 1.1, 0), FIRE, 3.0, 8.5]
		"wall_torch":
			s.kind(Sculpt.BODY).box(Vector3(0, 1.2, 0.03), Vector3(0.14, 0.3, 0.06), IRON).limb(Vector3(0, 1.28, 0.06), Vector3(0, 1.58, 0.26), 0.035, 0.05, IRON, 6)
			s.lathe(Vector3(0, 1.56, 0.27), [Vector2(0.04, 0), Vector2(0.11, 0.12), Vector2(0.08, 0.12), Vector2(0, 0.08)], IRON, 8)
			o.flames = [[Vector3(0, 1.62, 0.27), 0.6]]
			o.light = [Vector3(0, 1.8, 0.7), FIRE, 1.3, 5.0]
		"wall_banner":
			s.kind(Sculpt.BODY).limb(Vector3(-0.42, 2.0, 0.1), Vector3(0.42, 2.0, 0.1), 0.03, 0.03, IRON, 6)
			for k in 5:
				var x := (k - 2) * 0.16
				s.box(Vector3(x, 0.75 + absf(k - 2) * 0.12, 0.09 + 0.02 * (k % 2)), Vector3(0.165, 1.25 - absf(k - 2) * 0.12, 0.03), Color("#8a2430"))
			s.kind(Sculpt.RUNE).box(Vector3(0, 1.25, 0.14), Vector3(0.05, 0.42, 0.02), GOLD).box(Vector3(0.07, 1.42, 0.14), Vector3(0.14, 0.05, 0.02), GOLD)
		"wall_shield":
			s.kind(Sculpt.BODY)
			s.turn(Basis(Vector3.RIGHT, PI / 2.0), Vector3(0, 1.45, 0.06)).lathe(Vector3.ZERO, [Vector2(0.36, 0), Vector2(0.36, 0.05), Vector2(0.14, 0.12), Vector2(0, 0.17)], Color("#8f97a8"), 12).reset()
			for d in [-1, 1]:
				s.limb(Vector3(-0.5 * d, 0.95, 0.05), Vector3(0.5 * d, 1.95, 0.05), 0.03, 0.02, Color("#aeb6c4"), 5)
		"wall_sigil":
			s.box(Vector3(0, 0.75, 0.04), Vector3(1.0, 1.35, 0.1), stone, 0.96)
			o.glows = [[5, Vector3(0, 1.42, 0.12), 0.95, COLD, 0.9, false]]
			o.light = [Vector3(0, 1.4, 0.8), COLD, 0.9, 3.5]
		"wall_shelf":
			s.kind(Sculpt.WOOD).box(Vector3(0, 0, 0.17), Vector3(1.15, 0.08, 0.34), wood).box(Vector3(-0.55, 0, 0.17), Vector3(0.07, 1.85, 0.34), wood).box(Vector3(0.55, 0, 0.17), Vector3(0.07, 1.85, 0.34), wood)
			var tones := [Color("#7f1d1d"), Color("#2c4a7a"), Color("#3f6a3a"), Color("#8a6a2a"), Color("#5a3a6a")]
			for r in 4:
				s.kind(Sculpt.WOOD).box(Vector3(0, 0.42 + r * 0.45, 0.17), Vector3(1.1, 0.05, 0.34), wood)
				for b in 8:
					if (b * 7 + r * 3) % 5 != 0:
						s.kind(Sculpt.BODY).box(Vector3(-0.45 + b * 0.125, 0.06 + r * 0.45 if r == 0 else 0.47 + (r - 1) * 0.45, 0.17), Vector3(0.085, 0.24 + 0.03 * ((b + r) % 4), 0.22), tones[(b * 3 + r) % 5])
		"wall_skulls":
			for r in 3:
				for k in 5 - r:
					_skull(s, Vector3((k - (4 - r) / 2.0) * 0.27, 0.62 + r * 0.25, 0.12), 0.8, 0.0)
			s.kind(Sculpt.STONE).box(Vector3(0, 0.5, 0.14), Vector3(1.45, 0.12, 0.3), stone)
		"door_sealed", "door_open":
			for d in [-1, 1]:
				s.box(Vector3(1.38 * d, 0, -0.5), Vector3(0.6, 2.75, 0.95), stone, 0.94)
				s.box(Vector3(1.38 * d, 0, -0.5), Vector3(0.78, 0.35, 1.12), stone, 0.92)
				s.kind(Sculpt.BODY).ball(Vector3(1.38 * d, 2.9, -0.45), Vector3(0.22, 0.24, 0.22), IRON, 8, 5).kind(Sculpt.STONE)
			s.box(Vector3(0, 2.4, -0.5), Vector3(3.3, 0.55, 0.9), stone, 0.9)
			s.box(Vector3(0, 2.8, -0.5), Vector3(1.1, 0.5, 0.8), stone, 0.7)
			if art == "door_sealed":
				for d in [-1, 1]:
					s.kind(Sculpt.WOOD).box(Vector3(0.54 * d, 0, -0.42), Vector3(1.06, 2.4, 0.18), wood)
					for y in [0.35, 1.15, 1.95]:
						s.kind(Sculpt.BODY).box(Vector3(0.54 * d, y, -0.31), Vector3(1.04, 0.14, 0.06), IRON)
				s.kind(Sculpt.BODY).lit(0.9).box(Vector3(0, 0.95, -0.27), Vector3(0.34, 0.5, 0.08), Color("#e0452a"), 0.8)
				o.light = [Vector3(0, 1.4, 0.7), Color("#ff4a2a"), 0.8, 3.6]
			else:
				for d in [-1, 1]: # the leaves folded back
					s.kind(Sculpt.WOOD).box(Vector3(1.02 * d, 0, 0.02), Vector3(0.16, 2.35, 0.9), wood)
				o.glows = [[6, Vector3(0, 1.2, -0.5), 1.25, COLD, 0.9, false]]
				o.light = [Vector3(0, 1.3, 0.9), COLD, 2.2, 6.0]
		"town_portal":
			for k in 9:
				var a := lerpf(-0.35, PI + 0.35, k / 8.0)
				s.turn(Basis(Vector3.BACK, a - PI / 2.0), Vector3(cos(a) * 0.86, 1.05 + sin(a) * 0.95, 0)).box(Vector3(0, -0.12, 0), Vector3(0.36, 0.26, 0.3), stone, 0.85).reset()
			s.box(Vector3.ZERO, Vector3(1.9, 0.16, 0.8), stone, 0.92)
			o.glows = [[6, Vector3(0, 1.08, 0), 0.86, COLD, 1.0, false]]
			o.light = [Vector3(0, 1.1, 0.7), COLD, 2.2, 6.0]
		"rune_stone":
			s.box(Vector3.ZERO, Vector3(0.85, 0.18, 0.7), stone, 0.92)
			s.box(Vector3(0, 0.15, 0), Vector3(0.6, 1.7, 0.34), stone, 0.62)
			for k in 3:
				s.kind(Sculpt.RUNE).lit(0.8).box(Vector3(-0.05, 0.4 + k * 0.42, 0.185 - k * 0.018), Vector3(0.05, 0.3, 0.03), COLD).box(Vector3(0.06, 0.55 + k * 0.42, 0.18 - k * 0.018), Vector3(0.2, 0.045, 0.03), COLD)
			o.light = [Vector3(0, 1.0, 0.7), COLD, 1.4, 4.5]
		"statue":
			s.box(Vector3.ZERO, Vector3(0.9, 0.22, 0.9), stone, 0.94).box(Vector3(0, 0.22, 0), Vector3(0.68, 0.28, 0.68), stone, 0.94)
			s.lathe(Vector3(0, 0.5, 0), [Vector2(0.27, 0), Vector2(0.22, 0.5), Vector2(0.28, 0.98), Vector2(0.24, 1.14), Vector2(0.1, 1.2)], stone, 10, Vector2(1, 0.8))
			s.lathe(Vector3(0, 1.68, 0), [Vector2(0.12, 0), Vector2(0.17, 0.08), Vector2(0.16, 0.26), Vector2(0, 0.38)], stone, 8)
			for d in [-1, 1]:
				s.limb(Vector3(0.3 * d, 1.52, 0), Vector3(0.07 * d, 1.22, 0.27), 0.09, 0.07, stone, 7)
			s.box(Vector3(0, 0.5, 0.3), Vector3(0.1, 0.85, 0.05), stone, 0.9).box(Vector3(0, 1.28, 0.3), Vector3(0.36, 0.07, 0.07), stone)
		"weapon_rack":
			s.kind(Sculpt.WOOD)
			for d in [-1, 1]:
				s.box(Vector3(0.48 * d, 0, 0), Vector3(0.09, 1.25, 0.12), wood).box(Vector3(0.48 * d, 0, 0), Vector3(0.12, 0.09, 0.6), wood)
			s.box(Vector3(0, 0.4, 0), Vector3(1.05, 0.08, 0.1), wood).box(Vector3(0, 1.05, 0), Vector3(1.05, 0.08, 0.1), wood)
			for k in 4:
				var x := -0.33 + k * 0.22
				s.kind(Sculpt.WOOD).limb(Vector3(x, 0.08, 0.2), Vector3(x, 1.4, -0.02), 0.022, 0.022, wood, 5)
				s.kind(Sculpt.BODY)
				if k % 2 == 0:
					s.box(Vector3(x, 0.6, 0.07), Vector3(0.09, 0.95, 0.02), Color("#aeb6c4"), 0.4)
				else:
					s.box(Vector3(x, 1.22, 0.0), Vector3(0.3, 0.24, 0.05), Color("#aeb6c4"), 0.7)
		"reliquary":
			s.box(Vector3.ZERO, Vector3(0.8, 0.55, 0.6), stone, 0.9)
			for x in [-0.28, 0.28]:
				for z in [-0.2, 0.2]:
					s.kind(Sculpt.BODY).limb(Vector3(x, 0.55, z), Vector3(x, 1.2, z), 0.028, 0.028, GOLD, 6)
			s.lathe(Vector3(0, 1.2, 0), [Vector2(0.44, 0), Vector2(0.4, 0.09), Vector2(0.12, 0.26), Vector2(0, 0.44)], GOLD, 4, Vector2(1, 0.8))
			s.kind(Sculpt.RUNE).lit(1.0).lathe(Vector3(0, 0.62, 0), [Vector2(0, 0), Vector2(0.12, 0.2), Vector2(0, 0.46)], GOLD, 6)
			o.light = [Vector3(0, 0.95, 0.6), GOLD, 1.0, 3.6]
		"altar":
			s.box(Vector3.ZERO, Vector3(2.1, 0.2, 1.0), stone, 0.96).box(Vector3(0, 0.2, 0), Vector3(1.7, 0.6, 0.68), stone, 0.92).box(Vector3(0, 0.8, 0), Vector3(1.95, 0.15, 0.86), stone, 0.97)
			s.kind(Sculpt.BODY).box(Vector3(0, 0.3, 0.37), Vector3(0.5, 0.68, 0.03), Color("#8a2430"))
			for x in [-0.8, -0.66, 0.66, 0.8]:
				s.lathe(Vector3(x, 0.95, 0.05), [Vector2(0.05, 0), Vector2(0.045, 0.24 if absf(x) > 0.7 else 0.14), Vector2(0, 0.25 if absf(x) > 0.7 else 0.15)], Color("#f2e4c0"), 7)
				o.flames.append([Vector3(x, 1.18 if absf(x) > 0.7 else 1.08, 0.05), 0.2])
			o.light = [Vector3(0, 1.6, 0.5), Color("#ffc98a"), 1.3, 4.5]
		"holy_basin":
			s.lathe(Vector3.ZERO, [Vector2(0.46, 0), Vector2(0.44, 0.12), Vector2(0.17, 0.22), Vector2(0.15, 0.6), Vector2(0.46, 0.8), Vector2(0.48, 0.96), Vector2(0.4, 0.96), Vector2(0.36, 0.88), Vector2(0, 0.88)], stone, 14)
			s.kind(Sculpt.RUNE).lit(0.8).lathe(Vector3(0, 0.9, 0), [Vector2(0.38, 0), Vector2(0, 0.012)], COLD, 14)
			o.light = [Vector3(0, 1.4, 0), COLD, 1.6, 5.0]
		"dungeon_chest", "dungeon_chest_open", "strongbox":
			var c := Color("#5a6070") if art == "strongbox" else wood
			s.kind(Sculpt.BODY if art == "strongbox" else Sculpt.WOOD).box(Vector3.ZERO, Vector3(0.92, 0.44, 0.58), c, 1.03)
			for x in [-0.36, 0.36]:
				s.kind(Sculpt.BODY).box(Vector3(x, 0, 0), Vector3(0.09, 0.46, 0.63), GOLD)
			var open := art == "dungeon_chest_open"
			s.turn(Basis(Vector3.RIGHT, -1.9 if open else 0.0), Vector3(0, 0.45, -0.29))
			s.kind(Sculpt.BODY if art == "strongbox" else Sculpt.WOOD)
			s.box(Vector3(0, 0, 0.29), Vector3(0.95, 0.13, 0.6), c, 0.96).box(Vector3(0, 0.12, 0.29), Vector3(0.9, 0.12, 0.44), c, 0.85)
			for x in [-0.36, 0.36]:
				s.kind(Sculpt.BODY).box(Vector3(x, 0, 0.29), Vector3(0.09, 0.27, 0.62), GOLD, 0.75)
			s.reset()
			if open:
				s.lit(1.0).box(Vector3(0, 0.4, 0), Vector3(0.8, 0.045, 0.46), Color("#ffd98a"))
			else:
				s.kind(Sculpt.RUNE).lit(0.7).box(Vector3(0, 0.32, 0.31), Vector3(0.13, 0.18, 0.05), GOLD)
			if art != "strongbox":
				o.light = [Vector3(0, 0.9, 0.3), GOLD, 1.7, 4.5]
			o.bright = open
		"gold_pile":
			s.kind(Sculpt.BODY).lathe(Vector3.ZERO, [Vector2(0.55, 0), Vector2(0.42, 0.12), Vector2(0.2, 0.3), Vector2(0, 0.36)], GOLD, 10)
			for k in 26:
				var a := k * 2.4
				var r := 0.1 + 0.62 * sqrt(k / 26.0)
				s.turn(Basis(Vector3(sin(a * 3.0), 0.2, cos(a)).normalized(), 0.5), Vector3(cos(a) * r, maxf(0.02, 0.36 - r * 0.55), sin(a) * r)).lathe(Vector3.ZERO, [Vector2(0.075, 0), Vector2(0.075, 0.025), Vector2(0, 0.026)], GOLD.lightened(0.2), 8).reset()
			o.light = [Vector3(0, 0.7, 0), GOLD, 0.7, 2.6]
		"skull_pile":
			for r in 3:
				for k in [6, 4, 1][r]:
					var a: float = TAU * k / float([6, 4, 1][r]) + r
					var d: float = [0.36, 0.18, 0.0][r]
					_skull(s, Vector3(cos(a) * d, 0.13 + r * 0.2, sin(a) * d), 1.0, a)
		"bones":
			s.kind(Sculpt.BODY)
			for k in 5:
				var a := k * 1.9
				var p := Vector3(cos(a) * 0.24, 0.05, sin(a) * 0.2)
				s.limb(p, p + Vector3(cos(a * 2.3) * 0.32, 0.03, sin(a * 2.3) * 0.32), 0.035, 0.03, BONE, 5)
			_skull(s, Vector3(0.12, 0.13, -0.04), 0.95, 0.7)
		"rubble":
			for k in 8:
				var a := k * 2.4
				var r := 0.42 * sqrt(k / 8.0)
				s.turn(Basis(Vector3(0.3, 1, 0.2).normalized(), a), Vector3(cos(a) * r, 0, sin(a) * r)).box(Vector3.ZERO, Vector3(0.24, 0.2, 0.2) * (1.15 - r), stone, 0.7).reset()
		"pillar":
			s.box(Vector3.ZERO, Vector3(0.92, 0.2, 0.92), stone, 0.94)
			s.lathe(Vector3(0, 0.2, 0), [Vector2(0.42, 0), Vector2(0.36, 0.14), Vector2(0.33, 0.2), Vector2(0.3, 1.7), Vector2(0.34, 1.82), Vector2(0.2, 2.0), Vector2(0, 1.9)], stone, 9)
		"map_table":
			s.kind(Sculpt.WOOD).box(Vector3(0, 0.62, 0), Vector3(1.9, 0.12, 1.0), wood)
			for x in [-0.8, 0.8]:
				for z in [-0.36, 0.36]:
					s.box(Vector3(x, 0, z), Vector3(0.13, 0.62, 0.13), wood)
			s.kind(Sculpt.BODY).box(Vector3(0, 0.74, 0), Vector3(1.4, 0.02, 0.74), Color("#e0cfa0"))
			for k in 5: # the route, in little flags
				var x := -0.5 + k * 0.25
				s.kind(Sculpt.RUNE).lit(0.6).lathe(Vector3(x, 0.76, 0.18 * sin(k * 2.0)), [Vector2(0.045, 0), Vector2(0.02, 0.06), Vector2(0, 0.2)], COLD, 6)
			s.lit(0.0).kind(Sculpt.BODY).lathe(Vector3(0.78, 0.74, -0.3), [Vector2(0.06, 0), Vector2(0.05, 0.2), Vector2(0, 0.21)], Color("#f2e4c0"), 8)
			o.flames = [[Vector3(0.78, 0.93, -0.3), 0.24]]
			o.light = [Vector3(0.5, 1.5, 0.1), Color("#ffc98a"), 1.3, 4.2]
		"crates":
			s.kind(Sculpt.WOOD).box(Vector3(-0.2, 0, 0), Vector3(0.62, 0.6, 0.62), wood).turn(Basis(Vector3.UP, 0.4), Vector3(0.36, 0, 0.2)).box(Vector3.ZERO, Vector3(0.44, 0.42, 0.44), wood).turn(Basis(Vector3.UP, -0.3), Vector3(-0.16, 0.6, 0)).box(Vector3.ZERO, Vector3(0.44, 0.4, 0.44), wood).reset()
		"barrel":
			s.kind(Sculpt.WOOD).lathe(Vector3.ZERO, [Vector2(0.24, 0), Vector2(0.32, 0.32), Vector2(0.25, 0.68), Vector2(0.21, 0.68), Vector2(0.2, 0.62), Vector2(0, 0.62)], wood, 12)
			for y in [0.12, 0.5]:
				s.kind(Sculpt.BODY).lathe(Vector3(0, y, 0), [Vector2(0.29, 0), Vector2(0.325, 0.03), Vector2(0.3, 0.08)], IRON, 12)
		"floor_sigil":
			o.glows = [[5, Vector3(0, 0.02, 0), 2.7, tint, 0.55, true]]
		"summon_circle":
			o.glows = [[5, Vector3(0, 0.02, 0), 1.0, Color("#ff5a35"), 0.6, true]]
		"blood_pool":
			o.stain = Color("#8a1420")
		_:
			s.box(Vector3.ZERO, Vector3(0.5, 0.5, 0.5), stone, 0.8)
	return o


static func _skull(s: Sculpt, at: Vector3, size: float, yaw: float) -> void:
	s.kind(Sculpt.BODY).turn(Basis(Vector3.UP, yaw).scaled(Vector3.ONE * size), at)
	s.ball(Vector3(0, 0.02, 0), Vector3(0.12, 0.115, 0.13), BONE, 7, 5).box(Vector3(0, -0.12, 0.05), Vector3(0.13, 0.08, 0.11), BONE)
	s.box(Vector3(-0.045, 0.0, 0.1), Vector3(0.055, 0.055, 0.04), Color("#120d12")).box(Vector3(0.045, 0.0, 0.1), Vector3(0.055, 0.055, 0.04), Color("#120d12"))
	s.reset()
