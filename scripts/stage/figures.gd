class_name Figures
## Every figure on the stage, sculpted in code (Sculpt): the hero, the
## townsfolk, the monsters. A figure is a handful of rigid parts on pivots that
## ActorView swings. Units are tiles; feet at y = 0, facing +z.
##
## Figure: {parts: {body|head|arm_l|arm_r|leg_l|leg_r: {mesh, at}}, height,
##          radius (of its round base), color (what it bleeds)}

const COLORS := {
	# One dusty hue each, at about the same brightness; only fire (the cultist)
	# is allowed to be loud. Teal is left out on purpose: it means rhunes.
	"skeleton": Color("#e4d9bf"), "ghoul": Color("#93b862"), "archer": Color("#d08a90"), "brute": Color("#9c80d0"),
	"cultist": Color("#f28a3e"), "wraith": Color("#a4cdf0"), "warden": Color("#f0bb55"), "player": Color("#ffffff"),
}
const DARK := Color("#1b1820")
const STEEL := Color("#aeb6c4")
const LEATHER := Color("#6b4426")
const WOODEN := Color("#7a5230")
const GOLD := Color("#e8b040")

static var _cache := {}


static func color_of(kind: String) -> Color:
	return COLORS.get(kind, Color("#d8ccae"))


## weapon / offhand: what the hero holds (see weapon_shape), "" for others.
static func get_figure(kind: String, weapon := "", offhand := "") -> Dictionary:
	var key := "%s|%s|%s" % [kind, weapon, offhand]
	if not _cache.has(key):
		_cache[key] = _build(kind, weapon, offhand)
	return _cache[key]


## The silhouette of an equipped item, from its base's tags.
static func weapon_shape(item: Dictionary) -> String:
	if item.is_empty():
		return ""
	var tags: Array = ItemBases.get_base(item.baseId).tags
	var big: bool = "2h" in tags
	for t in ["bow", "wand", "staff", "spear", "dagger", "scepter"]:
		if t in tags:
			return t
	if "sword" in tags:
		return "greatsword" if big else "sword"
	if "axe" in tags:
		return "waraxe" if big else "axe"
	if "mace" in tags:
		return "maul" if big else "mace"
	return "tome" if "tome" in tags else ("shield" if "shield" in tags else "")


static func _part(s: Sculpt, at: Vector3) -> Dictionary:
	return {"mesh": s.mesh(), "at": at}


static func _eyes(s: Sculpt, y: float, z: float, gap: float, r: float, col: Color) -> void:
	s.lit(1.0)
	s.ball(Vector3(-gap, y, z), Vector3(r, r * 1.15, r * 0.6), col, 6, 4)
	s.ball(Vector3(gap, y, z), Vector3(r, r * 1.15, r * 0.6), col, 6, 4)
	s.lit(0.0)


static func _build(kind: String, weapon: String, offhand: String) -> Dictionary:
	if kind.begins_with("npc:"):
		return _townsfolk(kind.substr(4))
	match kind:
		"skeleton": return _skeleton(false)
		"archer": return _skeleton(true)
		"ghoul": return _ghoul()
		"brute": return _brute()
		"cultist": return _cultist()
		"wraith": return _wraith()
		"warden": return _warden()
	return _hero(weapon, offhand)


# ----------------------------------------------------------------- the hero
static func _hero(weapon: String, offhand: String) -> Dictionary:
	var cloth := Color("#e8e4dc")
	var trim := Color("#c23a3a")
	var body := Sculpt.new()
	# A long coat, belted, with a cape that hangs behind.
	body.lathe(Vector3.ZERO, [Vector2(0.33, 0.24), Vector2(0.27, 0.5), Vector2(0.2, 0.74), Vector2(0.24, 0.98), Vector2(0.2, 1.12), Vector2(0.08, 1.18)], cloth, 12, Vector2(1.0, 0.82))
	body.lathe(Vector3(0, 0.7, 0), [Vector2(0.215, 0), Vector2(0.235, 0.03), Vector2(0.215, 0.08)], LEATHER, 12, Vector2(1.02, 0.86))
	body.box(Vector3(0, 0.7, 0.19), Vector3(0.09, 0.08, 0.03), GOLD)
	for i in 5: # the cape: overlapping strips
		var x := (i - 2) * 0.12
		body.limb(Vector3(x * 0.75, 1.08, -0.17), Vector3(x * 1.35, 0.2 + absf(i - 2) * 0.07, -0.34), 0.06, 0.085, trim, 5)
	body.ball(Vector3(-0.24, 1.08, 0), Vector3(0.12, 0.09, 0.12), STEEL, 8, 4)
	body.ball(Vector3(0.24, 1.08, 0), Vector3(0.12, 0.09, 0.12), STEEL, 8, 4)
	var head := Sculpt.new()
	head.lathe(Vector3.ZERO, [Vector2(0.14, -0.04), Vector2(0.205, 0.08), Vector2(0.2, 0.22), Vector2(0.13, 0.36), Vector2(0.0, 0.47)], cloth, 10)
	head.ball(Vector3(0, 0.14, 0.1), Vector3(0.135, 0.15, 0.12), DARK, 8, 6)
	_eyes(head, 0.16, 0.205, 0.055, 0.03, Color("#fff2c8"))
	var arm_r := _arm(cloth, 0.42)
	_weapon(arm_r, weapon if weapon != "" else "club")
	var arm_l := _arm(cloth, 0.42)
	if offhand == "shield":
		arm_l.turn(Basis(Vector3.RIGHT, PI / 2.0), Vector3(-0.05, -0.36, 0.1))
		arm_l.lathe(Vector3.ZERO, [Vector2(0.0, -0.02), Vector2(0.27, 0.0), Vector2(0.27, 0.04), Vector2(0.1, 0.09), Vector2(0.0, 0.12)], STEEL, 10, Vector2(0.9, 1.15))
		arm_l.lathe(Vector3(0, 0.08, 0), [Vector2(0.07, 0), Vector2(0.05, 0.06), Vector2(0, 0.07)], GOLD, 8)
		arm_l.reset()
	elif offhand == "tome":
		arm_l.box(Vector3(0, -0.5, 0.12), Vector3(0.22, 0.28, 0.08), Color("#7f1d1d"))
		arm_l.box(Vector3(0, -0.49, 0.12), Vector3(0.23, 0.25, 0.055), Color("#e8dcc0"))
	return {"parts": {
		"body": _part(body, Vector3.ZERO), "head": _part(head, Vector3(0, 1.16, 0.02)),
		"arm_r": _part(arm_r, Vector3(-0.27, 1.06, 0.02)), "arm_l": _part(arm_l, Vector3(0.27, 1.06, 0.02)),
		"leg_r": _part(_leg(LEATHER, 0.42), Vector3(-0.11, 0.44, 0)), "leg_l": _part(_leg(LEATHER, 0.42), Vector3(0.11, 0.44, 0)),
	}, "height": 1.65, "radius": 0.36, "color": Color.WHITE}


static func _arm(col: Color, l: float, r := 0.065) -> Sculpt:
	var s := Sculpt.new()
	s.limb(Vector3.ZERO, Vector3(0, -l * 0.55, 0.03), r * 1.15, r, col)
	s.limb(Vector3(0, -l * 0.55, 0.03), Vector3(0, -l, 0.1), r, r * 0.8, col.darkened(0.15))
	return s


static func _leg(col: Color, l: float, r := 0.075) -> Sculpt:
	var s := Sculpt.new()
	s.limb(Vector3.ZERO, Vector3(0, -l + 0.07, 0), r, r * 0.8, col)
	s.box(Vector3(0, -l, 0.05), Vector3(r * 1.7, 0.09, r * 3.2), col.darkened(0.25), 0.8)
	return s


## Held in the fist at the end of an arm, pointing forward and up.
static func _weapon(s: Sculpt, shape: String) -> void:
	s.turn(Basis(Vector3.RIGHT, 0.95), Vector3(0, -0.42, 0.11))
	match shape:
		"sword", "greatsword", "dagger":
			var l: float = {"sword": 0.78, "greatsword": 1.15, "dagger": 0.4}[shape]
			var w := 0.12 if shape == "greatsword" else 0.075
			s.limb(Vector3(0, -0.14, 0), Vector3(0, 0.06, 0), 0.025, 0.025, LEATHER)
			s.ball(Vector3(0, -0.17, 0), Vector3.ONE * 0.04, GOLD, 6, 4)
			s.box(Vector3(0, 0.06, 0), Vector3(0.05, 0.045, 0.24 if l > 0.5 else 0.15), GOLD)
			s.kind(Sculpt.BODY)
			s.box(Vector3(0, 0.1, 0), Vector3(0.028, l, w), Color("#dfe6f2"), 0.75)
			s.spike(Vector3(0, 0.1 + l, 0), Vector3(0, 0.22 + l, 0), w * 0.36, Color("#dfe6f2"), 4)
			s.kind(Sculpt.RUNE).box(Vector3(0, 0.2, 0), Vector3(0.036, l * 0.55, w * 0.22), Color("#dfe6f2"), 0.3)
		"axe", "waraxe":
			var l := 0.95 if shape == "waraxe" else 0.62
			s.limb(Vector3(0, -0.16, 0), Vector3(0, l, 0), 0.026, 0.03, WOODEN)
			for side in ([1, -1] if shape == "waraxe" else [1]):
				for k in 3:
					s.box(Vector3(0, l - 0.24 - k * 0.025, side * (0.06 + k * 0.07)), Vector3(0.05 - k * 0.012, 0.18 + k * 0.05, 0.08), STEEL.lightened(k * 0.12))
			s.kind(Sculpt.RUNE).ball(Vector3(0, l - 0.13, 0), Vector3(0.045, 0.045, 0.045), STEEL, 6, 4)
		"spear", "staff":
			s.limb(Vector3(0, -0.5, 0), Vector3(0, 0.95, 0), 0.026, 0.024, WOODEN)
			if shape == "spear":
				s.spike(Vector3(0, 0.95, 0), Vector3(0, 1.28, 0), 0.06, Color("#dfe6f2"), 4)
				s.kind(Sculpt.RUNE).ball(Vector3(0, 0.93, 0), Vector3(0.05, 0.035, 0.05), GOLD, 6, 4)
			else:
				for k in 3:
					var a := TAU * k / 3.0
					s.limb(Vector3(0, 0.93, 0), Vector3(cos(a) * 0.09, 1.1, sin(a) * 0.09), 0.025, 0.015, WOODEN, 5)
				s.kind(Sculpt.RUNE).lit(0.8).ball(Vector3(0, 1.1, 0), Vector3.ONE * 0.075, Color("#ffffff"), 8, 6)
		"wand", "scepter":
			s.limb(Vector3(0, -0.1, 0), Vector3(0, 0.42, 0), 0.026, 0.02, Color("#efe2bf") if shape == "wand" else GOLD)
			s.kind(Sculpt.RUNE).lit(0.8).ball(Vector3(0, 0.47, 0), Vector3.ONE * (0.055 if shape == "wand" else 0.085), Color("#ffffff"), 8, 6)
		"bow":
			s.turn(Basis(Vector3.RIGHT, 0.0), Vector3(0, -0.42, 0.14))
			var pts: Array = [Vector3(0, -0.56, -0.12), Vector3(0, -0.36, 0.06), Vector3(0, 0, 0.12), Vector3(0, 0.36, 0.06), Vector3(0, 0.56, -0.12)]
			for k in 4:
				s.limb(pts[k], pts[k + 1], 0.028, 0.026, WOODEN, 5)
			s.kind(Sculpt.RUNE).limb(pts[0], pts[4], 0.007, 0.007, Color("#ffffff"), 4)
		_: # club, mace, maul
			var big := shape == "maul"
			var l := 0.85 if big else 0.55
			s.limb(Vector3(0, -0.16, 0), Vector3(0, l, 0), 0.028, 0.03, WOODEN)
			if big:
				s.box(Vector3(0, l - 0.16, 0), Vector3(0.26, 0.26, 0.46), STEEL.darkened(0.2), 0.94)
				s.kind(Sculpt.RUNE).box(Vector3(0, l - 0.09, 0), Vector3(0.28, 0.1, 0.12), Color.WHITE)
			else:
				var c := WOODEN if shape == "club" else STEEL
				s.ball(Vector3(0, l, 0), Vector3(0.1, 0.13, 0.1), c, 8, 5)
				for k in 6:
					var a := TAU * k / 6.0
					var d := Vector3(cos(a), 0.15 * (1 if k % 2 else -1), sin(a))
					s.spike(Vector3(0, l, 0) + d * 0.07, Vector3(0, l, 0) + d * 0.18, 0.035, STEEL.lightened(0.2), 4)
				s.kind(Sculpt.RUNE).lathe(Vector3(0, l - 0.16, 0), [Vector2(0.045, 0), Vector2(0.05, 0.03), Vector2(0.045, 0.05)], Color.WHITE, 8)
	s.kind(Sculpt.BODY).lit(0.0).reset()


# --------------------------------------------------------------- the monsters
static func _skeleton(archer: bool) -> Dictionary:
	var bone: Color = COLORS.archer if archer else COLORS.skeleton
	var body := Sculpt.new()
	for i in 4: # ribs
		var y := 0.74 + i * 0.09
		body.lathe(Vector3(0, y, 0), [Vector2(0.1 + i * 0.022, 0), Vector2(0.15 + i * 0.02, 0.025), Vector2(0.1 + i * 0.022, 0.055)], bone, 9, Vector2(1, 0.72))
	body.limb(Vector3(0, 0.46, -0.03), Vector3(0, 1.12, -0.05), 0.045, 0.04, bone.darkened(0.2), 5)
	body.lathe(Vector3(0, 0.42, 0), [Vector2(0.06, 0), Vector2(0.15, 0.06), Vector2(0.09, 0.14)], bone, 8, Vector2(1, 0.7))
	body.limb(Vector3(-0.22, 1.1, 0), Vector3(0.22, 1.1, 0), 0.05, 0.05, bone, 6)
	if archer: # a hood and a quiver
		body.limb(Vector3(0.1, 0.65, -0.2), Vector3(-0.12, 1.2, -0.2), 0.07, 0.08, LEATHER, 6)
		for k in 3:
			body.spike(Vector3(-0.12 + k * 0.03, 1.2, -0.2), Vector3(-0.2 + k * 0.05, 1.42, -0.22), 0.02, Color("#efe2bf"), 4)
	var head := Sculpt.new()
	head.ball(Vector3(0, 0.17, 0), Vector3(0.155, 0.165, 0.17), bone, 9, 6)
	head.box(Vector3(0, -0.02, 0.05), Vector3(0.17, 0.1, 0.17), bone.darkened(0.12), 1.1)
	head.box(Vector3(-0.055, 0.12, 0.13), Vector3(0.075, 0.08, 0.05), DARK)
	head.box(Vector3(0.055, 0.12, 0.13), Vector3(0.075, 0.08, 0.05), DARK)
	_eyes(head, 0.155, 0.155, 0.055, 0.024, Color("#ff5a3a") if not archer else Color("#d8fff6"))
	if archer:
		head.lathe(Vector3(0, 0.03, -0.03), [Vector2(0.17, 0), Vector2(0.2, 0.14), Vector2(0.15, 0.27), Vector2(0, 0.4)], bone.darkened(0.55), 9)
	else:
		head.spike(Vector3(-0.1, 0.27, 0), Vector3(-0.24, 0.44, -0.04), 0.04, bone, 5)
		head.spike(Vector3(0.1, 0.27, 0), Vector3(0.24, 0.44, -0.04), 0.04, bone, 5)
	var arm_r := _arm(bone, 0.46, 0.04)
	var arm_l := _arm(bone, 0.46, 0.04)
	if archer:
		_weapon(arm_l, "bow")
	else:
		_weapon(arm_r, "sword")
	return {"parts": {
		"body": _part(body, Vector3.ZERO), "head": _part(head, Vector3(0, 1.18, 0.02)),
		"arm_r": _part(arm_r, Vector3(-0.25, 1.09, 0)), "arm_l": _part(arm_l, Vector3(0.25, 1.09, 0)),
		"leg_r": _part(_leg(bone, 0.46, 0.045), Vector3(-0.09, 0.47, 0)), "leg_l": _part(_leg(bone, 0.46, 0.045), Vector3(0.09, 0.47, 0)),
	}, "height": 1.6, "radius": 0.34, "color": bone}


## Low, long-armed, all mouth.
static func _ghoul() -> Dictionary:
	var c: Color = COLORS.ghoul
	var body := Sculpt.new()
	body.limb(Vector3(0, 0.46, -0.2), Vector3(0, 0.8, 0.12), 0.17, 0.24, c, 9)
	for k in 5: # spines down the back
		var u := k / 4.0
		body.spike(Vector3(0, 0.62 + u * 0.36, -0.26 + u * 0.3), Vector3(0, 0.86 + u * 0.34, -0.48 + u * 0.26), 0.055, c.lightened(0.25), 4)
	var head := Sculpt.new()
	head.ball(Vector3(0, 0.08, 0.08), Vector3(0.2, 0.15, 0.24), c, 9, 6)
	head.ball(Vector3(0, -0.05, 0.13), Vector3(0.15, 0.09, 0.19), Color("#5a1020"), 8, 5)
	for k in 7:
		var a := lerpf(-1.1, 1.1, k / 6.0)
		head.spike(Vector3(sin(a) * 0.15, 0.03, 0.12 + cos(a) * 0.17), Vector3(sin(a) * 0.14, -0.09, 0.13 + cos(a) * 0.17), 0.026, Color("#fff8e0"), 4)
	_eyes(head, 0.15, 0.24, 0.09, 0.034, Color("#ffe14a"))
	head.spike(Vector3(-0.16, 0.12, 0), Vector3(-0.36, 0.24, -0.16), 0.06, c, 4)
	head.spike(Vector3(0.16, 0.12, 0), Vector3(0.36, 0.24, -0.16), 0.06, c, 4)
	var arms: Array = []
	for side in 2:
		var s := Sculpt.new()
		s.limb(Vector3.ZERO, Vector3(0, -0.28, 0.12), 0.075, 0.06, c, 6)
		s.limb(Vector3(0, -0.28, 0.12), Vector3(0, -0.6, 0.24), 0.06, 0.07, c.darkened(0.15), 6)
		for k in 3:
			s.spike(Vector3((k - 1) * 0.05, -0.6, 0.27), Vector3((k - 1) * 0.09, -0.72, 0.42), 0.028, Color("#fff8e0"), 4)
		arms.append(s)
	return {"parts": {
		"body": _part(body, Vector3.ZERO), "head": _part(head, Vector3(0, 0.88, 0.28)),
		"arm_r": _part(arms[0], Vector3(-0.24, 0.84, 0.12)), "arm_l": _part(arms[1], Vector3(0.24, 0.84, 0.12)),
		"leg_r": _part(_leg(c.darkened(0.2), 0.48, 0.075), Vector3(-0.13, 0.48, -0.16)), "leg_l": _part(_leg(c.darkened(0.2), 0.48, 0.075), Vector3(0.13, 0.48, -0.16)),
	}, "height": 1.25, "radius": 0.38, "color": c}


## A barrel of a thing, chained, with a jaw for a chest.
static func _brute() -> Dictionary:
	var c: Color = COLORS.brute
	var body := Sculpt.new()
	body.lathe(Vector3.ZERO, [Vector2(0.24, 0.4), Vector2(0.42, 0.62), Vector2(0.5, 1.0), Vector2(0.42, 1.4), Vector2(0.18, 1.58), Vector2(0, 1.6)], c, 12, Vector2(1, 0.86))
	body.ball(Vector3(0, 0.92, 0.32), Vector3(0.31, 0.17, 0.16), Color("#4a0d1e"), 10, 5)
	for k in 6:
		var x := lerpf(-0.24, 0.24, k / 5.0)
		body.spike(Vector3(x, 1.07, 0.44 - x * x), Vector3(x, 0.92, 0.5 - x * x), 0.045, Color("#fff8e0"), 4)
		body.spike(Vector3(x * 0.9 + 0.03, 0.78, 0.44 - x * x), Vector3(x * 0.9 + 0.03, 0.93, 0.5 - x * x), 0.045, Color("#fff8e0"), 4)
	for k in 11: # the chain
		var a := lerpf(0.0, PI, k / 10.0)
		body.ball(Vector3(cos(a) * 0.46, 1.42 - sin(a) * 0.2, 0.1 + sin(a) * 0.36), Vector3(0.055, 0.045, 0.045), STEEL, 6, 4)
	for k in 5:
		var a := lerpf(-1.0, 1.0, k / 4.0)
		body.spike(Vector3(sin(a) * 0.32, 1.42, -0.24), Vector3(sin(a) * 0.5, 1.78 - absf(a) * 0.1, -0.42), 0.075, c.lightened(0.3), 5)
	var head := Sculpt.new()
	head.ball(Vector3(0, 0.06, 0.02), Vector3(0.19, 0.17, 0.18), c, 9, 6)
	_eyes(head, 0.08, 0.17, 0.08, 0.035, Color("#ffffff"))
	head.spike(Vector3(-0.13, 0.15, 0), Vector3(-0.34, 0.4, 0.06), 0.06, Color("#efe2bf"), 5)
	head.spike(Vector3(0.13, 0.15, 0), Vector3(0.34, 0.4, 0.06), 0.06, Color("#efe2bf"), 5)
	var arms: Array = []
	for side in 2:
		var s := Sculpt.new()
		s.limb(Vector3.ZERO, Vector3(0, -0.42, 0.06), 0.15, 0.13, c, 8)
		s.limb(Vector3(0, -0.42, 0.06), Vector3(0, -0.8, 0.2), 0.13, 0.19, c.darkened(0.12), 8)
		s.lathe(Vector3(0, -0.72, 0.16), [Vector2(0.19, 0), Vector2(0.21, 0.05), Vector2(0.19, 0.1)], STEEL, 9)
		arms.append(s)
	return {"parts": {
		"body": _part(body, Vector3.ZERO), "head": _part(head, Vector3(0, 1.6, 0.16)),
		"arm_r": _part(arms[0], Vector3(-0.5, 1.28, 0.04)), "arm_l": _part(arms[1], Vector3(0.5, 1.28, 0.04)),
		"leg_r": _part(_leg(c.darkened(0.25), 0.5, 0.14), Vector3(-0.2, 0.5, 0)), "leg_l": _part(_leg(c.darkened(0.25), 0.5, 0.14), Vector3(0.2, 0.5, 0)),
	}, "height": 2.05, "radius": 0.52, "color": c}


static func _robe(s: Sculpt, col: Color, h: float, wide: float) -> void:
	s.lathe(Vector3.ZERO, [Vector2(wide, 0.03), Vector2(wide * 0.86, 0.18), Vector2(wide * 0.6, h * 0.6), Vector2(wide * 0.66, h * 0.86), Vector2(wide * 0.45, h * 0.97), Vector2(0.06, h)], col, 11, Vector2(1, 0.88))


## Robes and a lantern head: the fire is where the face should be.
static func _cultist() -> Dictionary:
	var c: Color = COLORS.cultist
	var body := Sculpt.new()
	_robe(body, c.darkened(0.3), 1.18, 0.36)
	body.lathe(Vector3(0, 0.98, 0), [Vector2(0.26, 0), Vector2(0.32, 0.03), Vector2(0.13, 0.2)], c, 9)
	for k in 9: # a tattered hem
		var a := TAU * k / 9.0
		body.spike(Vector3(cos(a) * 0.3, 0.16, sin(a) * 0.27), Vector3(cos(a) * 0.45, 0.0, sin(a) * 0.4), 0.075, c.darkened(0.4), 4)
	var head := Sculpt.new()
	head.lathe(Vector3.ZERO, [Vector2(0.13, -0.02), Vector2(0.2, 0.1), Vector2(0.19, 0.24), Vector2(0.1, 0.42), Vector2(0, 0.64)], c.darkened(0.3), 9)
	head.ball(Vector3(0, 0.14, 0.1), Vector3(0.13, 0.14, 0.11), Color("#1a0803"), 8, 5)
	_eyes(head, 0.16, 0.2, 0.05, 0.033, Color("#ffd25a"))
	var arm_r := _arm(c.darkened(0.2), 0.44, 0.075)
	arm_r.lit(1.0).ball(Vector3(0, -0.52, 0.16), Vector3.ONE * 0.09, Color("#ff9a3a"), 8, 5)
	return {"parts": {
		"body": _part(body, Vector3.ZERO), "head": _part(head, Vector3(0, 1.16, 0.02)),
		"arm_r": _part(arm_r, Vector3(-0.26, 1.04, 0.02)), "arm_l": _part(_arm(c.darkened(0.2), 0.44, 0.075), Vector3(0.26, 1.04, 0.02)),
	}, "height": 1.72, "radius": 0.38, "color": c}


## Never touches the ground.
static func _wraith() -> Dictionary:
	var c: Color = COLORS.wraith
	var body := Sculpt.new()
	body.lathe(Vector3.ZERO, [Vector2(0.0, 0.18), Vector2(0.09, 0.34), Vector2(0.21, 0.7), Vector2(0.28, 1.06), Vector2(0.2, 1.24), Vector2(0.06, 1.3)], c, 10, Vector2(1, 0.75))
	for k in 6: # shreds trailing behind
		var a := lerpf(-1.5, 1.5, k / 5.0)
		body.spike(Vector3(sin(a) * 0.22, 0.98 - absf(a) * 0.06, -0.1), Vector3(sin(a) * 0.5, 0.3 + 0.1 * (k % 2), -0.5), 0.075, c.darkened(0.15), 4)
	var head := Sculpt.new()
	head.lathe(Vector3.ZERO, [Vector2(0.1, -0.06), Vector2(0.18, 0.08), Vector2(0.17, 0.22), Vector2(0.09, 0.36), Vector2(0, 0.42)], c, 9)
	head.ball(Vector3(0, 0.1, 0.09), Vector3(0.12, 0.15, 0.1), Color("#030814"), 8, 5)
	_eyes(head, 0.14, 0.18, 0.05, 0.034, Color("#ffffff"))
	var arms: Array = []
	for side in 2:
		var s := Sculpt.new()
		s.limb(Vector3.ZERO, Vector3(0, -0.32, 0.2), 0.055, 0.045, c, 6)
		for k in 4:
			s.spike(Vector3((k - 1.5) * 0.03, -0.32, 0.22), Vector3((k - 1.5) * 0.09, -0.48, 0.5), 0.024, c.lightened(0.4), 4)
		arms.append(s)
	return {"parts": {
		"body": _part(body, Vector3.ZERO), "head": _part(head, Vector3(0, 1.3, 0.03)),
		"arm_r": _part(arms[0], Vector3(-0.27, 1.12, 0.03)), "arm_l": _part(arms[1], Vector3(0.27, 1.12, 0.03)),
	}, "height": 1.75, "radius": 0.34, "color": c, "floats": true}


## The Hourglass Warden: its chest is the glass, the sand still running.
static func _warden() -> Dictionary:
	var c: Color = COLORS.warden
	var iron := Color("#5a5f78")
	var body := Sculpt.new()
	body.lathe(Vector3(0, 0.62, 0), [Vector2(0.3, 0), Vector2(0.5, 0.08), Vector2(0.52, 0.18), Vector2(0.4, 0.24)], iron, 12)
	body.lit(0.75).lathe(Vector3(0, 0.84, 0), [Vector2(0.36, 0), Vector2(0.36, 0.16), Vector2(0.07, 0.5), Vector2(0.34, 0.86), Vector2(0.36, 0.98)], c, 14)
	body.lit(0.0).lathe(Vector3(0, 1.8, 0), [Vector2(0.4, 0), Vector2(0.62, 0.08), Vector2(0.6, 0.24), Vector2(0.24, 0.36), Vector2(0, 0.38)], iron, 12)
	for k in 5: # the frame around the glass, open at the front
		var a := PI / 2.0 + PI * 2.0 * (k + 0.5) / 5.0
		body.limb(Vector3(cos(a) * 0.45, 0.8, sin(a) * 0.45), Vector3(cos(a) * 0.52, 1.86, sin(a) * 0.52), 0.055, 0.055, GOLD, 6)
	for side in [-1, 1]:
		body.ball(Vector3(side * 0.68, 1.98, 0), Vector3(0.26, 0.22, 0.27), iron, 9, 5)
		for k in 3:
			body.spike(Vector3(side * (0.66 + k * 0.08), 2.1 - k * 0.05, -0.05), Vector3(side * (0.78 + k * 0.17), 2.48 - k * 0.18, -0.12), 0.07, GOLD, 5)
	for k in 7: # a long torn mantle
		var x := (k - 3) * 0.17
		body.limb(Vector3(x, 1.95, -0.42), Vector3(x * 1.35, 0.16 + 0.12 * (k % 2), -0.72), 0.1, 0.12, Color("#8a1f2a"), 5)
	var head := Sculpt.new()
	head.lathe(Vector3.ZERO, [Vector2(0.16, -0.04), Vector2(0.21, 0.06), Vector2(0.2, 0.28), Vector2(0.12, 0.38), Vector2(0, 0.42)], iron, 8)
	head.box(Vector3(0, 0.12, 0.17), Vector3(0.3, 0.07, 0.08), DARK)
	_eyes(head, 0.155, 0.205, 0.08, 0.04, Color("#ffd25a"))
	for k in 5: # a crown of clock hands
		var a := lerpf(-1.1, 1.1, k / 4.0)
		head.spike(Vector3(sin(a) * 0.17, 0.32, 0), Vector3(sin(a) * 0.46, 0.52 + cos(a) * 0.36, 0), 0.045, GOLD, 4)
	var arm_r := Sculpt.new()
	arm_r.limb(Vector3.ZERO, Vector3(0, -0.52, 0.06), 0.15, 0.13, iron, 8).limb(Vector3(0, -0.52, 0.06), Vector3(0, -0.98, 0.24), 0.14, 0.15, iron.lightened(0.1), 8)
	arm_r.turn(Basis(Vector3.RIGHT, 0.85), Vector3(0, -1.0, 0.26))
	arm_r.limb(Vector3(0, -0.6, 0), Vector3(0, 1.5, 0), 0.05, 0.05, WOODEN, 6)
	arm_r.box(Vector3(0, 1.28, 0), Vector3(0.36, 0.4, 0.8), iron, 0.92)
	arm_r.lit(0.7).box(Vector3(0, 1.4, 0), Vector3(0.38, 0.14, 0.4), c)
	arm_r.lit(0.0).reset()
	var arm_l := Sculpt.new()
	arm_l.limb(Vector3.ZERO, Vector3(0, -0.52, 0.06), 0.15, 0.13, iron, 8).limb(Vector3(0, -0.52, 0.06), Vector3(0, -0.98, 0.24), 0.14, 0.17, iron.lightened(0.1), 8)
	return {"parts": {
		"body": _part(body, Vector3.ZERO), "head": _part(head, Vector3(0, 2.18, 0.08)),
		"arm_r": _part(arm_r, Vector3(-0.72, 1.92, 0.05)), "arm_l": _part(arm_l, Vector3(0.72, 1.92, 0.05)),
		"leg_r": _part(_leg(iron, 0.68, 0.17), Vector3(-0.24, 0.68, 0)), "leg_l": _part(_leg(iron, 0.68, 0.17), Vector3(0.24, 0.68, 0)),
	}, "height": 2.9, "radius": 0.75, "color": c}


# -------------------------------------------------------------- the townsfolk
const FOLK := {
	"maren": {"robe": "#b8322e", "trim": "#e8b040", "skin": "#d9a27c"},
	"varn": {"robe": "#3a5fb0", "trim": "#e8dcc0", "skin": "#e0b594"},
	"ysolde": {"robe": "#3f9a58", "trim": "#e8dcc0", "skin": "#a8714e"},
	"brannoc": {"robe": "#7a5230", "trim": "#3a3f4c", "skin": "#c68660"},
	"pell": {"robe": "#d9a63a", "trim": "#7f3a1d", "skin": "#e0b594"},
	"odo": {"robe": "#7a3fa8", "trim": "#e8b040", "skin": "#d9a27c"},
}


static func _townsfolk(id: String) -> Dictionary:
	var f: Dictionary = FOLK.get(id, FOLK.varn)
	var robe := Color(f.robe)
	var trim := Color(f.trim)
	var skin := Color(f.skin)
	var body := Sculpt.new()
	var h := 1.16
	_robe(body, robe, h, 0.4 if id == "brannoc" else 0.34)
	body.lathe(Vector3(0, 0.66, 0), [Vector2(0.235, 0), Vector2(0.26, 0.03), Vector2(0.235, 0.08)], trim, 11, Vector2(1, 0.9))
	var head := Sculpt.new()
	head.ball(Vector3(0, 0.15, 0), Vector3(0.155, 0.18, 0.16), skin, 10, 7)
	head.ball(Vector3(0, 0.13, 0.16), Vector3(0.03, 0.035, 0.035), skin, 6, 4)
	_eyes(head, 0.175, 0.145, 0.058, 0.02, Color("#fff6dd"))
	var arm_r := _arm(robe, 0.44, 0.075)
	var arm_l := _arm(robe, 0.44, 0.075)
	match id:
		"maren": # the captain: a crested helm, a cape, a spear
			head.lathe(Vector3(0, 0.18, -0.01), [Vector2(0.175, 0), Vector2(0.17, 0.1), Vector2(0.1, 0.19), Vector2(0, 0.22)], STEEL, 10)
			for k in 6:
				head.limb(Vector3(0, 0.36, 0.1 - k * 0.05), Vector3(0, 0.52 - k * 0.035, 0.06 - k * 0.07), 0.035, 0.025, robe, 5)
			body.ball(Vector3(-0.25, 1.05, 0), Vector3(0.13, 0.1, 0.13), STEEL, 8, 4).ball(Vector3(0.25, 1.05, 0), Vector3(0.13, 0.1, 0.13), STEEL, 8, 4)
			_weapon(arm_r, "spear")
		"varn": # the lorekeeper: a beard to the belt and a book
			head.lathe(Vector3(0, 0.16, -0.02), [Vector2(0.18, 0), Vector2(0.17, 0.1), Vector2(0.1, 0.24), Vector2(0, 0.5)], robe, 10)
			head.turn(Basis(Vector3.RIGHT, 0.35), Vector3(0, -0.02, 0.12)).lathe(Vector3(0, -0.42, 0), [Vector2(0, 0), Vector2(0.09, 0.2), Vector2(0.13, 0.42), Vector2(0.06, 0.52)], Color("#f2efe6"), 7, Vector2(1, 0.6)).reset()
			arm_l.box(Vector3(0, -0.52, 0.16), Vector3(0.3, 0.06, 0.24), Color("#7f1d1d")).box(Vector3(0, -0.47, 0.16), Vector3(0.27, 0.05, 0.21), Color("#f2efe6"))
		"ysolde": # the herbalist: a shawl and a bundle of green
			head.lathe(Vector3(0, 0.02, -0.03), [Vector2(0.17, 0), Vector2(0.19, 0.16), Vector2(0.12, 0.31), Vector2(0, 0.35)], trim, 10, Vector2(1, 0.9))
			head.ball(Vector3(0, 0.15, 0.08), Vector3(0.12, 0.14, 0.1), skin, 8, 6)
			_eyes(head, 0.175, 0.17, 0.05, 0.018, Color("#fff6dd"))
			for k in 6:
				var a := TAU * k / 6.0
				arm_l.spike(Vector3(0, -0.44, 0.13), Vector3(cos(a) * 0.14, -0.2, 0.2 + sin(a) * 0.12), 0.04, Color("#6fdc6a"), 4)
		"brannoc": # the smith: broad, an apron, the hammer
			body.box(Vector3(0, 0.22, 0.2), Vector3(0.38, 0.78, 0.13), trim, 0.8)
			body.ball(Vector3(0, 1.0, 0), Vector3(0.36, 0.2, 0.24), robe, 10, 5)
			head.lathe(Vector3(0, -0.06, 0.05), [Vector2(0.05, -0.12), Vector2(0.14, 0), Vector2(0.15, 0.12)], Color("#5a2a14"), 8)
			_weapon(arm_r, "maul")
		"pell": # the trader: a hat with a brim and a pack bigger than them
			head.lathe(Vector3(0, 0.24, 0), [Vector2(0.3, 0), Vector2(0.3, 0.02), Vector2(0.16, 0.04), Vector2(0.14, 0.18), Vector2(0, 0.2)], trim, 12)
			body.box(Vector3(0, 0.5, -0.34), Vector3(0.52, 0.66, 0.3), LEATHER, 0.85)
			body.limb(Vector3(-0.32, 1.2, -0.34), Vector3(0.32, 1.2, -0.34), 0.1, 0.1, Color("#8fa0b8"), 8)
			arm_l.ball(Vector3(0, -0.54, 0.12), Vector3(0.09, 0.1, 0.09), LEATHER, 8, 5)
		"odo": # the gambler: a tall hat and a die
			head.lathe(Vector3(0, 0.25, 0), [Vector2(0.24, 0), Vector2(0.24, 0.02), Vector2(0.14, 0.03), Vector2(0.16, 0.36), Vector2(0, 0.37)], Color("#2a1a3a"), 12)
			head.lathe(Vector3(0, 0.3, 0), [Vector2(0.145, 0), Vector2(0.155, 0.02), Vector2(0.15, 0.06)], trim, 12)
			arm_r.turn(Basis(Vector3(1, 1, 0).normalized(), 0.6), Vector3(0, -0.5, 0.2)).box(Vector3.ZERO, Vector3.ONE * 0.16, Color("#f2efe6")).reset()
	return {"parts": {
		"body": _part(body, Vector3.ZERO), "head": _part(head, Vector3(0, h - 0.02, 0.01)),
		"arm_r": _part(arm_r, Vector3(-0.25, 1.02, 0.02)), "arm_l": _part(arm_l, Vector3(0.25, 1.02, 0.02)),
	}, "height": 1.65, "radius": 0.36, "color": robe}
