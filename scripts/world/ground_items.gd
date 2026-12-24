class_name GroundItems
extends Node2D
## Loot on the ground, the D2 moment. Drops are never drawn as items: each is a
## name label over a glowing ring on the floor and a beam of light whose height
## and colour say how good it is (junk barely glows; a unique stands out across
## the room). A drop flies out of its source as a spark, lands with a flash,
## then its beam shoots up and the name appears. Rare and better also light the
## room around them. Labels stack so they never overlap.
##
## This node (on the Overlay layer) holds the labels in UI px; the glow lives on
## the 3D Stage. Entry positions are floor positions; `rect` is in screen px.

const LABEL_PAD := 3
const LABEL_LIFT := 7 # label bottom sits this far above the drop point (UI px)
const BG := Color(0, 0, 0, 0.74)
const BG_HOVER := Color(0.25, 0.2, 0.4, 0.92)

## How each tier glows. beam: height in world px (0 = none); ring: floor ring radius;
## glow: ring/beam strength; light: light radius (0 = none); motes: specks
## drifting up the beam; border: label outline; halo: a sigil round the ring.
const TIERS := {
	"gold": {"color": Palette.GOLD, "beam": 0, "ring": 5, "glow": 0.6, "light": 0, "energy": 0.0, "motes": 0, "border": false, "halo": false},
	"crude": {"color": Palette.CRUDE, "beam": 14, "ring": 7, "glow": 0.4, "light": 0, "energy": 0.0, "motes": 0, "border": false, "halo": false},
	"normal": {"color": Palette.BONE, "beam": 22, "ring": 8, "glow": 0.5, "light": 0, "energy": 0.0, "motes": 0, "border": false, "halo": false},
	"socketed": {"color": Palette.ASH, "beam": 28, "ring": 8, "glow": 0.6, "light": 0, "energy": 0.0, "motes": 0, "border": false, "halo": false},
	"magic": {"color": Palette.MAGIC, "beam": 60, "ring": 9, "glow": 0.85, "light": 0, "energy": 0.0, "motes": 2, "border": false, "halo": false},
	"rare": {"color": Palette.RARE, "beam": 100, "ring": 10, "glow": 0.95, "light": 44, "energy": 0.55, "motes": 4, "border": true, "halo": false},
	"rhune": {"color": Palette.RHUNE, "beam": 136, "ring": 11, "glow": 1.0, "light": 52, "energy": 0.75, "motes": 6, "border": true, "halo": true},
	"unique": {"color": Palette.UNIQUE, "beam": 184, "ring": 12, "glow": 1.0, "light": 60, "energy": 0.85, "motes": 9, "border": true, "halo": true},
}

var nav: ZoneNav
var stage: Stage
var entries: Array = []
var _hovered = null
var _seq := 0


static func tier_of(drop: Dictionary) -> String:
	if drop.kind == "gold":
		return "gold"
	var item: Dictionary = drop.item
	var base := ItemBases.get_base(item.baseId)
	if base.get("category", "") == "rhune":
		return "rhune"
	match String(item.quality):
		"unique", "rhuneword":
			return "unique"
		"rare":
			return "rare"
		"magic":
			return "magic"
		"crude":
			return "crude"
	if int(item.get("sockets", 0)) > 0:
		return "socketed"
	return "normal"


func _label_for(drop: Dictionary) -> Array:
	if drop.kind == "gold":
		return ["%d Gold" % int(drop.amount), Color(Palette.GOLD)]
	return [ItemText.item_name(drop.item), Color(ItemText.item_color(drop.item))]


func _landing_spot(origin: Vector2, i: int) -> Vector2:
	for tries in 24:
		var a := randf() * TAU
		var r := 24.0 + randf() * (34.0 + i * 5)
		var p := origin + Vector2(cos(a), sin(a)) * r
		if not nav.walkable(p, 4):
			continue
		var crowded := false
		for e in entries:
			if e.pos.distance_to(p) < 22:
				crowded = true
				break
		if not crowded:
			return p
	return origin + Vector2(randf_range(-15, 15), 12)


func spawn(drops: Array, origin: Vector2) -> void:
	for i in drops.size():
		add(drops[i], _landing_spot(origin, i), origin, i * 0.08)


func add(drop: Dictionary, at: Vector2, from: Variant = null, delay := 0.0) -> Dictionary:
	var tier: Dictionary = TIERS[tier_of(drop)]
	var col := Color(String(tier.color))
	var info := _label_for(drop)
	var label := Fx.pixel_label(info[0], info[1], 10, 0)
	var bg := StyleBoxFlat.new()
	bg.bg_color = BG
	bg.content_margin_left = LABEL_PAD
	bg.content_margin_right = LABEL_PAD
	bg.content_margin_top = 0
	bg.content_margin_bottom = 0
	if tier.border:
		bg.set_border_width_all(1)
		bg.border_color = Color(col, 0.7)
		bg.content_margin_left = LABEL_PAD + 1
		bg.content_margin_right = LABEL_PAD + 1
		bg.content_margin_top = 1
		bg.content_margin_bottom = 1
	label.add_theme_stylebox_override("normal", bg)
	add_child(label)
	label.reset_size()
	label.visible = false

	_seq += 1
	var e := {
		"id": _seq, "drop": drop, "pos": at.round(), "label": label, "bg": bg, "tier": tier, "color": col,
		"rect": Rect2(), "landed": false, "t": 0.0, "phase": randf() * TAU, "flash": 0.0, "hover": false,
		"anim": {} if from == null else {"from": from, "t": -delay, "dur": 0.5, "h": 1.0 + randf() * 0.5},
	}
	_build(e)
	entries.append(e)
	if from == null:
		_land(e, false)
	return e


## The glow of one drop on the current stage.
func _build(e: Dictionary) -> void:
	var tier: Dictionary = e.tier
	var col: Color = e.color
	var root := Node3D.new()
	root.position = stage.to_3d(e.pos)
	stage.add_child(root)
	e.node = root
	var r := float(tier.ring) / 32.0 * 1.15
	e.ring = stage.add_glow(2, Vector3(0, 0.03, 0), r, col, 0.0, true, root)
	e.halo = stage.add_glow(5, Vector3(0, 0.035, 0), r * 1.9, col, 0.0, true, root) if tier.halo else null
	e.beam = null
	if int(tier.beam) > 0:
		e.beam = stage.add_glow(3, Vector3.ZERO, 1.0, col, 0.0, false, root)
	e.light = null
	if int(tier.light) > 0:
		var l := OmniLight3D.new()
		l.position = Vector3(0, 0.9, 0)
		l.light_color = col
		l.omni_range = float(tier.light) / 32.0 * 2.2
		l.light_energy = 0.0
		root.add_child(l)
		e.light = l
	e.motes = []
	for i in int(tier.motes):
		e.motes.append(stage.add_glow(4, Vector3.ZERO, 0.06, col, 0.0, false, root))
	e.spark = stage.add_glow(4, Vector3.ZERO, 0.24, col.lerp(Color.WHITE, 0.35), 1.0, false, root)
	e.spark.visible = false


## The look changed: move every glow onto the new stage.
func set_stage(s: Stage) -> void:
	stage = s
	for e in entries:
		_build(e)


func remove(e: Dictionary) -> void:
	entries.erase(e)
	e.label.queue_free()
	e.node.queue_free()
	stage.burst(e.pos, 0.2, e.color, 6, Vector2.ZERO, 2.0)
	if is_same(_hovered, e):
		_hovered = null


## Pin labels over their drops and stack them upward so none overlap
## (nearest the bottom of the screen first).
func layout_labels() -> void:
	var placed: Array[Rect2] = []
	var k := View.ui_scale
	for e in entries:
		e.at2 = stage.screen(e.pos) / k
	var sorted := entries.duplicate()
	sorted.sort_custom(func(a, b): return a.at2.y > b.at2.y if absf(a.at2.y - b.at2.y) > 0.01 else a.id < b.id)
	for e in sorted:
		if not e.landed:
			continue
		var sz: Vector2 = e.label.size
		var r := Rect2(roundf(e.at2.x - sz.x / 2.0), roundf(e.at2.y - LABEL_LIFT - sz.y), sz.x, sz.y)
		for guard in 30:
			var hit := false
			for p in placed:
				if r.intersects(p):
					r.position.y = p.position.y - r.size.y - 1
					hit = true
					break
			if not hit:
				break
		e.rect = Rect2(r.position * k, r.size * k)
		e.label.position = r.position
		placed.append(r)


## Entry whose label (or floor ring) is under a screen point.
func hit(p: Vector2):
	for i in range(entries.size() - 1, -1, -1):
		var e = entries[i]
		if not e.landed:
			continue
		if e.rect.has_point(p) or stage.ground(p).distance_to(e.pos) < 10.0:
			return e
	return null


func set_hovered(e) -> void:
	if is_same(_hovered, e):
		return
	if _hovered:
		_hovered.bg.bg_color = BG
		_hovered.hover = false
	_hovered = e
	if e:
		e.bg.bg_color = BG_HOVER
		e.hover = true


func _process(delta: float) -> void:
	for e in entries:
		if e.anim.is_empty():
			_glow(e, delta)
			continue
		var a: Dictionary = e.anim
		a.t += delta
		if a.t < 0:
			continue
		e.spark.visible = true
		var k := minf(1.0, a.t / a.dur)
		var p: Vector2 = a.from.lerp(e.pos, k) - e.pos
		e.spark.position = Vector3(p.x / 32.0, 0.25 + sin(k * PI) * a.h, p.y / 32.0)
		if k >= 1.0:
			e.anim = {}
			_land(e, true)
	layout_labels()


## Touchdown: flash, sparks, the beam shoots up, the name appears.
func _land(e: Dictionary, flourish: bool) -> void:
	e.landed = true
	e.label.visible = true
	e.spark.visible = false
	if not flourish:
		e.t = 1.0
		return
	e.flash = 1.0
	if int(e.tier.light) > 0:
		stage.burst(e.pos, 0.2, e.color, 10 + int(e.tier.motes), Vector2.ZERO, 3.5)
		stage.flash(e.pos, e.color, 3.0 * float(e.tier.glow))


## Idle glow: the beam rises in, then breathes; hover brightens it.
func _glow(e: Dictionary, delta: float) -> void:
	e.t += delta
	var t: float = e.t
	var tier: Dictionary = e.tier
	var pulse := 0.88 + 0.12 * sin(t * 2.4 + float(e.phase))
	e.flash = maxf(0.0, float(e.flash) - delta / 0.4)
	var bright: float = (float(tier.glow) * pulse + (0.3 if e.hover else 0.0)) * (1.0 + float(e.flash) * 1.6)
	e.ring.material_override.set_shader_parameter("strength", bright)
	if e.halo:
		e.halo.material_override.set_shader_parameter("strength", bright * 0.7)
	if e.beam:
		var h := float(tier.beam) / 32.0 * (1.0 if t >= 0.22 else maxf(0.02, ease(t / 0.22, 0.4)))
		e.beam.scale = Vector3(0.34, h * 0.5, 1)
		e.beam.position.y = h * 0.5
		e.beam.material_override.set_shader_parameter("strength", bright * 1.3)
	if e.light:
		e.light.light_energy = float(tier.energy) * 2.2 * minf(1.0, t / 0.3) * pulse * (1.0 + float(e.flash))
	var n: int = e.motes.size()
	for i in n:
		var u := fmod(t * 0.32 + float(i) / n + float(e.phase), 1.0)
		var m: MeshInstance3D = e.motes[i]
		m.position = Vector3(sin(i * 2.4 + t * 0.8) * 0.13, u * float(tier.beam) / 32.0 * 0.9, cos(i * 1.7 + t * 0.7) * 0.13)
		m.material_override.set_shader_parameter("strength", sin(u * PI) * float(tier.glow))
