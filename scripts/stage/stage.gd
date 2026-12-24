class_name Stage
extends Node3D
## The 3D stage a zone is played on. The rules still run on the flat floor in
## world pixels (Zone, ZoneNav, Arena); the Stage only shows them: 32 px = 1
## unit, floor (x, y) → (x / 32, height, y / 32). It owns the camera, lights,
## room, props, projectiles, sparks and the paint map, and turns screen points
## into floor points and back. Rebuilt whole when the look changes.

const PX := 32.0
const FOV := 28.0
const PITCH := deg_to_rad(52.0)
const YAW := deg_to_rad(45.0)
const CANDLE := Vector3(-4.5, 13.0, 21.0) # off the board's left edge, as the camera sees it

var look := StageLook.GRIT
var style: Dictionary
var solid: ShaderMaterial # everything that isn't an actor
var paint: PaintMap
var camera: Camera3D
var essence := StageLook.PLAIN
## Tools: >1 pulls the camera back.
var pull := 1.0

var pitch := PITCH
var _px := 1.0 # device pixels per drawn pixel
var _screen: ShaderMaterial

var _focus := Vector3.ZERO
var _want := Vector2.ZERO
var _shift := 0.0
var _hero := Vector3.ZERO
var _hero_light: OmniLight3D
var _key: Light3D
var _flash: OmniLight3D
var _flash_e := 0.0
var _shake := 0.0
var _t := 0.0
var _flicker: Array = [] # [light, energy, phase]
var _props := {} # Prop -> Node3D
var _shots := {} # shot dict id -> node
var _motes: Array = []
var _glow_quad: QuadMesh
var _flat_quad: PlaneMesh


func setup(zone: Zone, which: int) -> void:
	name = "Stage"
	look = which
	style = StageLook.style(look)
	var g: Array = zone.get_meta("grid")
	var tiles := Vector2i(g[0].size(), g.size())
	_glow_quad = QuadMesh.new()
	_glow_quad.size = Vector2(2, 2)
	_flat_quad = PlaneMesh.new()
	_flat_quad.size = Vector2(2, 2)
	paint = PaintMap.new()
	add_child(paint)
	paint.setup(tiles, float(style.fade))

	solid = ShaderMaterial.new()
	solid.shader = StageLook.shader(look)
	solid.set_shader_parameter("map_size", Vector2(tiles))
	solid.set_shader_parameter("paint", paint.get_texture())
	solid.set_shader_parameter("accent", style.accent)
	if StageLook.modelled(look):
		StageLook.surfaces(solid)

	camera = Camera3D.new()
	camera.fov = FOV
	if look == StageLook.GRIT: # true isometric, like the pre-rendered games
		camera.projection = Camera3D.PROJECTION_ORTHOGONAL
		pitch = deg_to_rad(42.0)
	camera.near = 1.0
	camera.far = 140.0
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = style.background
	env.ambient_light_source = Environment.AMBIENT_SOURCE_DISABLED
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_white = 3.0
	env.glow_enabled = true
	env.glow_intensity = 0.55
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 0.85
	camera.environment = env
	add_child(camera)
	camera.make_current()

	if look == StageLook.TABLETOP:
		var candle := OmniLight3D.new()
		candle.position = CANDLE
		candle.light_color = style.sun
		candle.light_energy = 6.0
		candle.omni_range = 62.0
		candle.omni_attenuation = 0.55
		candle.shadow_enabled = true
		candle.shadow_bias = 0.12
		candle.shadow_normal_bias = 1.0
		add_child(candle)
		_key = candle
		_flicker.append([candle, candle.light_energy, 0.0])
	else:
		var moon := DirectionalLight3D.new()
		moon.basis = Basis.looking_at(style.sun_dir, Vector3.UP)
		moon.light_color = style.sun
		moon.light_energy = style.sun_energy
		moon.shadow_enabled = true
		moon.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
		moon.directional_shadow_max_distance = 42.0
		moon.shadow_opacity = 0.85
		add_child(moon)
		_key = moon
	_hero_light = OmniLight3D.new()
	_hero_light.omni_range = style.hero_range
	_hero_light.light_energy = style.hero_energy
	_hero_light.omni_attenuation = 1.1
	_hero_light.shadow_enabled = style.hero_shadow
	_hero_light.shadow_bias = 0.08
	add_child(_hero_light)
	_flash = OmniLight3D.new()
	_flash.omni_range = 7.0
	_flash.light_energy = 0.0
	_flash.visible = false
	add_child(_flash)

	StageEnv.build(self, zone)
	_add_vignette()
	View.changed.connect(_apply_quality)
	_apply_quality()


func _exit_tree() -> void:
	get_viewport().scaling_3d_scale = 1.0
	get_viewport().scaling_3d_mode = Viewport.SCALING_3D_MODE_BILINEAR


func _apply_quality() -> void:
	var vp := get_viewport()
	if vp == null:
		return
	vp.scaling_3d_mode = Viewport.SCALING_3D_MODE_BILINEAR
	vp.scaling_3d_scale = View.render_scale()
	vp.msaa_3d = Viewport.MSAA_4X if View.quality() >= 2 else (Viewport.MSAA_2X if View.quality() == 1 else Viewport.MSAA_DISABLED)
	_px = 1.0
	if look == StageLook.GRIT: # ~300 lines, one drawn pixel = a whole number of screen pixels
		_px = maxf(1.0, roundf(View.device_size.y / 300.0))
		vp.scaling_3d_mode = Viewport.SCALING_3D_MODE_NEAREST
		vp.scaling_3d_scale = 1.0 / _px
		vp.msaa_3d = Viewport.MSAA_DISABLED
		if _screen:
			_screen.set_shader_parameter("px", _px)
	_key.shadow_enabled = View.quality() > 0
	_hero_light.shadow_enabled = style.hero_shadow and View.quality() > 0


# ---------------------------------------------------------------- building
func actor_material() -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = StageLook.shader(look)
	m.set_shader_parameter("essence", essence)
	if StageLook.modelled(look):
		StageLook.surfaces(m)
	return m


func add_mesh(s: Sculpt, shadows := true, parent: Node3D = null) -> MeshInstance3D:
	if s.count == 0:
		return null
	var mi := MeshInstance3D.new()
	mi.mesh = s.mesh()
	mi.material_override = solid
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	(parent if parent else self).add_child(mi)
	return mi


func add_glow(shape: int, at: Vector3, size: float, color: Color, strength := 1.0, flat := false, parent: Node3D = null) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = _flat_quad if flat else _glow_quad
	mi.material_override = StageLook.glow(shape, color, strength)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mi.position = at
	mi.scale = Vector3.ONE * size
	(parent if parent else self).add_child(mi)
	return mi


func add_flame(at: Vector3, size: float, parent: Node3D = null) -> void:
	var f := add_glow(1, at + Vector3(0, size * 0.5, 0), size * 0.5, StageProps.FIRE, 1.0, false, parent)
	f.scale = Vector3(size * 0.36, size * 0.52, 1)


## Put a sculpted object somewhere; returns its node.
func furnish(art: String, at: Vector3, yaw := 0.0, tint := Color.WHITE) -> Node3D:
	var d := StageProps.build(art, look, tint)
	var n := Node3D.new()
	n.position = at
	n.rotation.y = yaw
	add_child(n)
	var mi := add_mesh(d.solid, true, n)
	if mi:
		n.set_meta("mesh", mi)
	for f in d.flames:
		add_flame(f[0], f[1], n)
	for gl in d.glows:
		add_glow(gl[0], gl[1], gl[2], gl[3], gl[4], gl[5], n)
	if not d.light.is_empty():
		var l := OmniLight3D.new()
		l.position = d.light[0]
		l.light_color = d.light[1]
		l.light_energy = d.light[2]
		l.omni_range = d.light[3]
		l.distance_fade_enabled = true
		l.distance_fade_begin = 34.0
		l.distance_fade_length = 6.0
		n.add_child(l)
		_flicker.append([l, l.light_energy, randf() * 10.0])
	if d.has("stain"):
		paint.splat(Vector2(at.x, at.z), 0.8, d.stain)
	return n


## Show a Prop from the zone (again, after its art changed).
func place_prop(p: Prop) -> void:
	remove_prop(p)
	if p.art == "":
		return
	var at := Vector3(p.position.x / PX, 0, p.position.y / PX)
	if p.art.begins_with("wall_"):
		at.z = ceilf(at.z - 0.01) # flat against the wall face
	elif p.art == "floor_sigil":
		at.z -= 3.0 # 2D props are anchored at their bottom edge
	elif p.art == "summon_circle":
		at.z -= 1.0
	elif p.block != Vector2i.ZERO:
		at.z -= 0.45
	if p.art.begins_with("door_"):
		at.z = floorf(p.position.y / PX) + 0.95
	_props[p] = furnish(p.art, at, 0.0, p.modulate)


func remove_prop(p: Prop) -> void:
	if not _props.has(p):
		return
	var n: Node3D = _props[p]
	for i in range(_flicker.size() - 1, -1, -1):
		if n.is_ancestor_of(_flicker[i][0]):
			_flicker.remove_at(i)
	n.queue_free()
	_props.erase(p)


func highlight_prop(p: Prop, on: bool) -> void:
	if not _props.has(p) or not _props[p].has_meta("mesh"):
		return
	var mi: MeshInstance3D = _props[p].get_meta("mesh")
	if on:
		var m: ShaderMaterial = solid.duplicate()
		m.set_shader_parameter("flash", 0.12)
		mi.material_override = m
	else:
		mi.material_override = solid


func make_actor(kind: String, weapon := "", offhand := "", size := 1.0, tint := Color.WHITE) -> ActorView:
	var a: ActorView = ModelView.new() if StageLook.modelled(look) else ActorView.new()
	add_child(a)
	a.setup(self, kind, weapon, offhand, size, tint)
	return a


# ------------------------------------------------------------ screen <-> floor
func to_3d(p: Vector2, h := 0.0) -> Vector3:
	return Vector3(p.x / PX, h, p.y / PX)


## Where a floor point (world px), h units up, is on screen (device px).
func screen(p: Vector2, h := 0.0) -> Vector2:
	return camera.unproject_position(to_3d(p, h))


## The floor point (world px) under a screen point.
func ground(s: Vector2) -> Vector2:
	var o := camera.project_ray_origin(s)
	var d := camera.project_ray_normal(s)
	if d.y > -0.001:
		return Vector2(o.x, o.z) * PX
	var hit := o - d * (o.y / d.y)
	return Vector2(hit.x, hit.z) * PX


## Which way "up the screen" (and so on) runs across the floor.
static func from_keys(v: Vector2) -> Vector2:
	return v.rotated(-YAW)


## How far a click is from a standing figure, in units of its half-width
## (under 1 = on it).
func body_hit(s: Vector2, at: Vector2, half_w: float, h: float) -> float:
	var a := screen(at)
	var b := screen(at, h)
	var side := screen(at + from_keys(Vector2(half_w * PX, 0))).distance_to(a)
	var c := Geometry2D.get_closest_point_to_segment(s, a, b)
	return s.distance_to(c) / maxf(1.0, side)


## Screen box around a prop (for hovering and clicking).
func prop_rect(p: Prop) -> Rect2:
	if not _props.has(p):
		return Rect2(screen(p.position), Vector2.ZERO)
	var n: Node3D = _props[p]
	var box := AABB(Vector3(-0.8, 0, -0.8), Vector3(1.6, 0.1, 1.6))
	if n.has_meta("mesh"):
		box = n.get_meta("mesh").mesh.get_aabb()
	var r := Rect2(camera.unproject_position(n.transform * box.get_center()), Vector2.ZERO)
	for i in 8:
		r = r.expand(camera.unproject_position(n.transform * box.get_endpoint(i)))
	return r


# ------------------------------------------------------------------ camera
func look_at_floor(p: Vector2, shift_px: float, snap := false) -> void:
	_want = p
	_shift = shift_px
	if snap:
		_focus = to_3d(p)
		_place_camera()


func _place_camera() -> void:
	# As tall a slice of the world as the zoom setting asks for.
	var view_h := View.device_size.y / float(View.world_zoom) / PX * 0.84 * pull
	var dist := view_h * 0.5 / tan(deg_to_rad(FOV * 0.5))
	var back := Vector3(sin(YAW) * cos(pitch), sin(pitch), cos(YAW) * cos(pitch))
	var right := Vector3(cos(YAW), 0, -sin(YAW))
	var at := _focus + Vector3(0, 0.6, 0) + right * (_shift / PX)
	if _shake > 0.0:
		at += (right * sin(_t * 71.0) + Vector3.UP * sin(_t * 93.0)) * _shake * 0.12
	camera.basis = Basis.looking_at(-back, Vector3.UP)
	if look == StageLook.GRIT:
		camera.size = view_h
		dist = 40.0
		# Move in whole drawn pixels, or the picture crawls.
		var cell := view_h * _px / View.device_size.y
		var up := camera.basis.y
		at += right * (snappedf(at.dot(right), cell) - at.dot(right)) + up * (snappedf(at.dot(up), cell) - at.dot(up))
	camera.position = at + back * dist


func shake(amount: float) -> void:
	_shake = minf(1.6, maxf(_shake, amount))


## A burst of light where something happened.
func flash(at: Vector2, color: Color, energy: float) -> void:
	_flash.position = to_3d(at, 1.1)
	_flash.light_color = color
	_flash_e = energy


# ------------------------------------------------------------------- marks
func splat(at: Vector2, size: float, color: Color, dir := Vector2.ZERO) -> void:
	paint.splat(at / PX, size * float(style.splat), color, dir)


## Drops (ink) or chips (tabletop) thrown from a point.
func burst(at: Vector2, h: float, color: Color, amount: int, dir := Vector2.ZERO, speed := 3.0) -> void:
	var p := CPUParticles3D.new()
	p.position = to_3d(at, h)
	p.one_shot = true
	p.amount = amount * (3 if look == StageLook.HORDE else 1)
	p.lifetime = 0.7
	p.explosiveness = 0.95
	p.direction = Vector3(dir.x, 0.9, dir.y).normalized()
	p.spread = 45.0 if dir != Vector2.ZERO else 80.0
	p.initial_velocity_min = speed * 0.4
	p.initial_velocity_max = speed * 1.3
	p.gravity = Vector3(0, -11, 0)
	p.scale_amount_min = 0.5
	p.scale_amount_max = 1.5
	var c := Curve.new()
	c.add_point(Vector2(0, 1))
	c.add_point(Vector2(1, 0))
	p.scale_amount_curve = c
	var m: PrimitiveMesh = BoxMesh.new() if look != StageLook.INK else SphereMesh.new()
	if m is BoxMesh:
		m.size = Vector3(0.09, 0.05, 0.07)
	else:
		m.radius = 0.045
		m.height = 0.12
		m.radial_segments = 6
		m.rings = 3
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = color if look == StageLook.INK else color.darkened(0.25)
	m.material = mat
	p.mesh = m
	p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(p)
	p.emitting = true
	get_tree().create_timer(1.0).timeout.connect(p.queue_free)


## The arc a melee swing leaves in the air.
func slash(at: Vector2, dir: Vector2) -> void:
	var a := SlashArc.new()
	a.position = to_3d(at, 0.75)
	a.rotation.y = atan2(dir.x, dir.y)
	if look == StageLook.HORDE:
		a.scale = Vector3.ONE * 1.5
	a.color = essence if essence != StageLook.PLAIN else Color("#fff2d6")
	add_child(a)


class SlashArc extends MeshInstance3D:
	var color := Color.WHITE
	var t := 0.0
	var _m: ShaderMaterial

	func _ready() -> void:
		var im := ImmediateMesh.new()
		im.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
		for i in 15:
			var u := i / 14.0
			var a := lerpf(-1.2, 1.2, u)
			var fat := sin(u * PI)
			im.surface_set_color(Color(1, 1, 1, u * fat))
			im.surface_set_uv(Vector2(u, 0))
			im.surface_add_vertex(Vector3(sin(a) * 1.35, 0.1, cos(a) * 1.35))
			im.surface_set_color(Color(1, 1, 1, 0))
			im.surface_set_uv(Vector2(u, 1))
			im.surface_add_vertex(Vector3(sin(a) * (1.35 - 0.75 * fat), 0.0, cos(a) * (1.35 - 0.75 * fat)))
		im.surface_end()
		mesh = im
		_m = StageLook.glow(0, color, 1.0)
		material_override = _m
		cast_shadow = SHADOW_CASTING_SETTING_OFF

	func _process(delta: float) -> void:
		t += delta
		_m.set_shader_parameter("strength", maxf(0.0, 1.0 - t / 0.18))
		if t > 0.18:
			queue_free()


# ------------------------------------------------------------- projectiles
const SHOT_COLORS := {"bolt": Color("#8fe6ff"), "mob_fire": Color("#ff8a35"), "mob_frost": Color("#6fd6ff")}


func sync_shots(shots: Array) -> void:
	var seen := {}
	for s in shots:
		if not s.has("id"):
			s.id = Time.get_ticks_usec() * 1000 + randi() % 1000
		seen[s.id] = true
		if not _shots.has(s.id):
			_shots[s.id] = _make_shot(s)
		_shots[s.id].position = to_3d(s.pos, 0.75)
	for id in _shots.keys():
		if not seen.has(id):
			_shots[id].queue_free()
			_shots.erase(id)


func _make_shot(s: Dictionary) -> Node3D:
	var n := Node3D.new()
	add_child(n)
	n.rotation.y = atan2(s.vel.x, s.vel.y)
	if String(s.kind).ends_with("arrow"):
		var m := Sculpt.new(Sculpt.BODY)
		m.limb(Vector3(0, 0, -0.32), Vector3(0, 0, 0.26), 0.02, 0.02, Color("#d8ccae"), 5)
		m.lit(0.6).spike(Vector3(0, 0, 0.24), Vector3(0, 0, 0.44), 0.05, Color("#ffffff"), 4)
		m.lit(0.0).box(Vector3(0, -0.05, -0.3), Vector3(0.015, 0.1, 0.16), Color("#c23a3a")).box(Vector3(0, -0.008, -0.3), Vector3(0.1, 0.015, 0.16), Color("#c23a3a"))
		add_mesh(m, true, n)
		return n
	var col: Color = SHOT_COLORS.get(s.kind, Color("#8fe6ff"))
	if s.kind == "bolt" and essence != StageLook.PLAIN:
		col = essence
	for k in 4:
		add_glow(4, Vector3(0, 0, -k * 0.16), 0.3 - k * 0.055, col, 1.0 - k * 0.2, false, n)
	return n


# -------------------------------------------------------------- the hero's light
func set_build(color: Color, motes: Array) -> void:
	essence = color
	solid.set_shader_parameter("essence", color)
	_hero_light.light_color = color.lerp(Color.WHITE, 0.15)
	for m in _motes:
		m.queue_free()
	_motes.clear()
	for c in motes:
		_motes.append(add_glow(4, Vector3.ZERO, 0.17, c, 1.0))


func set_hero(p: Vector2) -> void:
	_hero = to_3d(p)


func _process(delta: float) -> void:
	var raw := delta
	delta = minf(delta, 0.05)
	_t += delta
	_focus = _focus.lerp(to_3d(_want), 1.0 - exp(-11.0 * delta))
	_shake = maxf(0.0, _shake - delta * 5.0)
	_place_camera()
	_hero_light.position = _hero + (Vector3(1.0, 3.2, 1.6) if StageLook.modelled(look) else Vector3(0.5, 2.3, 0.5))
	for f in _flicker:
		f[2] += delta
		f[0].light_energy = f[1] * (0.9 + 0.07 * sin(f[2] * 7.3) + 0.05 * sin(f[2] * 13.1 + 1.7))
	_flash_e = maxf(0.0, _flash_e - delta * 16.0 * maxf(0.3, _flash_e * 0.4))
	_flash.visible = _flash_e > 0.01
	_flash.light_energy = _flash_e
	for i in _motes.size():
		var a := _t * 1.7 + TAU * i / _motes.size()
		_motes[i].position = _hero + Vector3(cos(a) * 0.62, 0.95 + sin(_t * 2.3 + i * 2.0) * 0.16, sin(a) * 0.62)
	solid.set_shader_parameter("hero", _hero)
	var mid := _hero + Vector3(0, 0.8, 0)
	var k := get_viewport().scaling_3d_scale
	var s: Vector2 = camera.unproject_position(mid) * k
	var up: Vector2 = camera.unproject_position(mid + Vector3(0, 1.0, 0)) * k
	solid.set_shader_parameter("cut", Vector4(s.x, s.y, -(camera.global_transform.affine_inverse() * mid).z, s.distance_to(up) * 2.4))
	# Automatic quality: step down when the picture can't keep up.
	View.report_frame(raw)


func _add_vignette() -> void:
	var layer := CanvasLayer.new()
	layer.layer = 1
	add_child(layer)
	var sh := Shader.new()
	sh.code = "shader_type canvas_item;\nuniform float strength = 0.6;\nvoid fragment() {\n\tvec2 d = (UV - 0.5) * vec2(1.0, 1.1);\n\tCOLOR = vec4(0.008, 0.006, 0.014, smoothstep(0.3, 0.8, length(d)) * strength);\n}\n"
	var m := ShaderMaterial.new()
	m.shader = sh
	if look == StageLook.GRIT:
		m.shader = load("res://assets/shaders/grit_screen.gdshader")
		m.set_shader_parameter("lut", load("res://assets/art/surface/grit_lut.png"))
		_screen = m
	m.set_shader_parameter("strength", style.vignette)
	var r := ColorRect.new()
	r.material = m
	r.mouse_filter = Control.MOUSE_FILTER_IGNORE
	r.set_anchors_preset(Control.PRESET_FULL_RECT)
	layer.add_child(r)
