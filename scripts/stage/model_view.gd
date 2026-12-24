class_name ModelView
extends ActorView
## A figure played by an artist-made model (Cast) with real clips. Attack clips
## are scrubbed by the game's own swing and wind-up, so the blow you see lands
## when the rules say it does. In 32-Bit it moves like a pre-rendered sprite:
## 12 poses a second, 16 directions.

const POSES := 12.0

var part: Dictionary
var _anim: AnimationPlayer
var _skel: Skeleton3D
var _mats: Array[ShaderMaterial] = []
var _line: ShaderMaterial
var _line_color := Color("#07050a")
var _clip := ""
var _debt := 0.0
var _grit := false
var _k := 1.0
var _last_yaw := 0.0


func setup(stage: Stage, k: String, weapon := "", offhand := "", size := 1.0, tint := Color.WHITE) -> void:
	kind = k
	look = stage.look
	_grit = look == StageLook.GRIT
	part = Cast.part_of(k, weapon, offhand)
	height = float(part.h) * size
	bleed = Color(String(part.blood))
	_size = size
	_tilt = Node3D.new()
	add_child(_tilt)
	var root := Cast.scene("cast/" + String(part.model))
	_tilt.add_child(root)
	_skel = root.find_children("*", "Skeleton3D", true, false)[0]
	_line = ShaderMaterial.new()
	_line.shader = load("res://assets/shaders/outline.gdshader")
	if tint != Color.WHITE:
		_line_color = tint.darkened(0.2)
	for mi in root.find_children("*", "MeshInstance3D", true, false):
		if part.get("hide", []).any(func(h): return String(mi.name).ends_with(h)):
			mi.queue_free()
			continue
		_dress(stage, mi, tint, "Eyes" in String(mi.name))
	for side in ["r", "l"]:
		if part.get(side, "") != "":
			_hold(stage, part[side], "handslot." + side, tint)
	# Proportions. Theirs are toy-like; 32-Bit wants smaller heads and longer legs.
	var tall := 2.05
	if part.get("iron", false):
		tall = 3.9
	else:
		_scale_bone("head", 0.6 if _grit else 0.76)
		if _grit:
			tall = 1.88
			_scale_bone("hand.r", 1.15)
			_scale_bone("hand.l", 1.15)
	_k = float(part.h) / tall
	scale = Vector3.ONE * _k * size
	_line.set_shader_parameter("width", (0.03 if _grit else 0.024) / _k / size * sqrt(size * float(part.h) / 1.6))
	_line.set_shader_parameter("color", _line_color)
	_anim = root.find_children("*", "AnimationPlayer", true, false)[0] if part.get("own_clips", false) else AnimationPlayer.new()
	if not part.get("own_clips", false):
		root.add_child(_anim)
		_anim.root_node = NodePath("..")
		_anim.add_animation_library("", Cast.clips())
	_anim.callback_mode_process = AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL
	for n in [part.walk, part.idle]:
		_anim.get_animation(n).loop_mode = Animation.LOOP_LINEAR
	_yaw = randf() * TAU
	_play(part.idle)
	_anim.advance(randf() * 2.0)


func _scale_bone(bone: String, s: float) -> void:
	var i := _skel.find_bone(bone)
	if i >= 0:
		_skel.set_bone_pose_scale(i, Vector3.ONE * s)


func _dress(stage: Stage, mi: MeshInstance3D, tint: Color, eyes := false) -> void:
	var skin := Cast.skin_of(mi.mesh)
	mi.mesh = Cast.prepared(mi.mesh, mi.transform)
	var m := stage.actor_material()
	m.set_shader_parameter("skinned", true)
	m.set_shader_parameter("skin", skin)
	m.set_shader_parameter("seed", randf() * 10.0)
	m.set_shader_parameter("iron", part.get("iron", false))
	m.set_shader_parameter("tint", Color(String(part.get("tint", "#ffffff"))) if not eyes else Color.WHITE)
	m.set_shader_parameter("dye", 0.0 if eyes else float(part.get("dye", 0.0)))
	m.set_shader_parameter("rim", Color("#7f6bff") if tint == Color.WHITE else tint)
	m.set_shader_parameter("self_glow", 3.0 if eyes else float(part.get("glow", 0.0)))
	if not eyes:
		m.next_pass = _line
	mi.material_override = m
	_mats.append(m)


func _hold(stage: Stage, gear: String, bone: String, tint: Color) -> void:
	var at := BoneAttachment3D.new()
	at.bone_name = bone
	_skel.add_child(at)
	var g := Cast.scene("gear/" + gear)
	at.add_child(g)
	var keep: Dictionary = part
	part = part.duplicate()
	for key in ["tint", "dye"]: # steel stays steel
		part.erase(key)
	part.erase("iron")
	for mi in g.find_children("*", "MeshInstance3D", true, false):
		_dress(stage, mi, tint)
	part = keep


func _play(n: String, blend := 0.0) -> void:
	if _clip != n:
		_clip = n
		_anim.play(n, blend)


## Hold a clip at a share of its length.
func _scrub(n: String, u: float) -> void:
	_play(n)
	var l := _anim.get_animation(n).length
	_anim.seek(clampf(u, 0.0, 0.999) * l, true)


func _process(delta: float) -> void:
	delta = minf(delta, 0.05)
	_t += delta
	_flash = maxf(0.0, _flash - delta * 9.0)
	_squash *= exp(-13.0 * delta)
	for m in _mats:
		m.set_shader_parameter("flash", _flash)
		m.set_shader_parameter("windup", windup)
	_line.set_shader_parameter("color", Color("#ffd98a") if highlight else _line_color)
	_yaw = lerp_angle(_yaw, atan2(facing.x, facing.y), 1.0 - exp(-14.0 * delta))
	if dead_t >= 0.0:
		dead_t += delta
	_debt += delta
	if _grit:
		if _debt < 1.0 / POSES and swing < 0.0 and _flash < 0.5:
			return
		_last_yaw = snappedf(_yaw, TAU / 16.0)
	else:
		_last_yaw = _yaw
	var step := _debt
	_debt = 0.0
	_pose(step)


func _pose(step: float) -> void:
	var lift := 0.0
	var pitch := float(part.get("stoop", 0.0))
	var hit := float(part.get("hit", 0.42))
	var tall := 1.0 - _squash * 0.16
	var grow := 1.0
	if dead_t >= 0.0:
		_scrub(part.die, minf(1.0, dead_t / 0.85))
		lift = -maxf(0.0, dead_t - 1.5) * 1.4
	elif swing >= 0.0 and kind == "player":
		_scrub(part.attack, swing / 0.55 * hit if swing < 0.55 else lerpf(hit, 0.95, (swing - 0.55) / 0.45))
	elif swing >= 0.0:
		_scrub(part.attack, lerpf(hit, 0.95, (swing - 0.45) / 0.55))
	elif windup > 0.0:
		_scrub(part.attack, hit * 0.85 * ease(windup, 0.6))
	else:
		_play(part.walk if moving else part.idle, 0.0 if _grit else 0.12)
		_anim.advance(step * (1.35 if moving else 1.0))
	if part.get("floats", false) and dead_t < 0.0:
		lift += 0.25 + sin(_t * 2.1) * 0.1
	if born < 1.0:
		grow = ease(born, 0.35)
		lift -= (1.0 - grow) * 1.6
	_tilt.basis = Basis(Vector3.UP, _last_yaw) * Basis(Vector3.RIGHT, pitch * (0.5 if swing >= 0.0 else 1.0))
	_tilt.scale = Vector3(2.0 - tall, tall, 2.0 - tall)
	_tilt.position.y = lift / _k
