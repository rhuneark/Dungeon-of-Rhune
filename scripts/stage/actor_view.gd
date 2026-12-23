class_name ActorView
extends Node3D
## One figure on the stage: the parts from Figures, posed every frame from what
## the game says it is doing. Ink figures flow, lean and collapse into their own
## puddle; tabletop pieces are walked across the board by an invisible hand and
## topple over.

var kind := ""
var look := 0
var fig: Dictionary
var height := 1.6
var mat: ShaderMaterial
var bleed := Color.WHITE

var facing := Vector2.DOWN
var moving := false
var swing := -1.0 # 0..1 through an attack, -1 = not attacking
var windup := 0.0 # 0..1, a monster about to strike
var highlight := false
var born := 1.0 # 0..1, appearing
var dead_t := -1.0

var _tilt: Node3D
var _parts := {}
var _yaw := 0.0
var _t := 0.0
var _stride := 0.0
var _walk := 0.0
var _squash := 0.0
var _flash := 0.0
var _size := 1.0
var _tint := Color.WHITE
var _fall := Vector2.DOWN


func setup(stage: Stage, k: String, weapon := "", offhand := "", size := 1.0, tint := Color.WHITE) -> void:
	kind = k
	look = stage.look
	fig = Figures.get_figure(k, weapon, offhand)
	_size = size
	_tint = tint
	height = float(fig.height) * size
	bleed = fig.color if k != "player" else stage.essence
	if tint != Color.WHITE:
		bleed = Color(fig.color).lerp(tint, 0.6)
	mat = stage.actor_material()
	mat.set_shader_parameter("seed", randf() * 10.0)
	mat.set_shader_parameter("tint", tint)
	_t = randf() * 5.0
	_tilt = Node3D.new()
	add_child(_tilt)
	for id in fig.parts:
		var mi := MeshInstance3D.new()
		mi.mesh = fig.parts[id].mesh
		mi.material_override = mat
		mi.position = fig.parts[id].at
		_tilt.add_child(mi)
		_parts[id] = mi
	if look == StageLook.TABLETOP: # every piece stands on a round base
		var s := Sculpt.new(Sculpt.BODY)
		var r := float(fig.radius) * 1.15
		s.lathe(Vector3.ZERO, [Vector2(r, 0), Vector2(r * 1.05, 0.03), Vector2(r * 0.95, 0.09), Vector2(0, 0.1)], Color("#2c2320"), 18)
		var base := MeshInstance3D.new()
		base.mesh = s.mesh()
		base.material_override = stage.solid
		_tilt.add_child(base)
		for id in _parts:
			_parts[id].position.y += 0.08
	_yaw = randf() * TAU
	scale = Vector3.ONE * size


func face(v: Vector2) -> void:
	if v.length_squared() > 0.0001:
		facing = v.normalized()


func snap_facing(v: Vector2) -> void:
	face(v)
	_yaw = atan2(facing.x, facing.y)


func hit(strength := 0.4) -> void:
	_squash = minf(1.0, _squash + 0.4 + strength * 0.5)
	_flash = 0.85


## Knocked down by a blow travelling along `away`.
func die(away: Vector2) -> void:
	dead_t = 0.0
	_fall = away.normalized() if away.length() > 0.01 else -facing
	_flash = 0.8


func revive() -> void:
	dead_t = -1.0


func place(ground: Vector2) -> void:
	position = Vector3(ground.x / 32.0, position.y, ground.y / 32.0)


func _process(delta: float) -> void:
	delta = minf(delta, 0.05)
	_t += delta
	_flash = maxf(0.0, _flash - delta * 7.0)
	_squash *= exp(-13.0 * delta)
	_walk += ((1.0 if moving else 0.0) - _walk) * minf(1.0, delta * 12.0)
	_yaw = lerp_angle(_yaw, atan2(facing.x, facing.y), 1.0 - exp(-14.0 * delta))
	mat.set_shader_parameter("flash", maxf(_flash, 0.16 if highlight else 0.0))
	mat.set_shader_parameter("windup", windup)
	if dead_t >= 0.0:
		dead_t += delta
		_dying(delta)
		return
	_stride += delta * (2.0 + _walk * 11.0)
	var beat := absf(sin(_stride))
	var tabletop := look == StageLook.TABLETOP
	var lift := 0.0
	var pitch := 0.0
	var roll := 0.0
	if tabletop:
		lift = beat * _walk * 0.26
		pitch = _walk * 0.08 - windup * 0.34
		roll = sin(_stride) * 0.15 * _walk
	else:
		lift = beat * _walk * 0.07
		pitch = 0.17 * _walk - windup * 0.26
		if fig.get("floats", false):
			lift = 0.14 + sin(_t * 2.1) * 0.06
	if windup > 0.65:
		pitch += sin(_t * 60.0) * 0.025
	# The swing: wind back, then through.
	var arm := 0.0
	var twist := 0.0
	if swing >= 0.0:
		var a := swing
		arm = lerpf(0.0, -2.5, ease(a / 0.4, 0.5)) if a < 0.4 else (lerpf(-2.5, 0.5, ease((a - 0.4) / 0.2, 2.0)) if a < 0.6 else lerpf(0.5, 0.0, (a - 0.6) / 0.4))
		twist = lerpf(0.0, 0.5, a / 0.4) if a < 0.4 else lerpf(0.5, -0.5, minf(1.0, (a - 0.4) / 0.2)) if a < 0.6 else lerpf(-0.5, 0.0, (a - 0.6) / 0.4)
		pitch += 0.28 * sin(clampf((a - 0.35) / 0.4, 0.0, 1.0) * PI)
		if tabletop:
			pitch += 0.2 * sin(clampf((a - 0.35) / 0.4, 0.0, 1.0) * PI)
	_tilt.basis = Basis(Vector3.UP, _yaw + twist) * Basis(Vector3.RIGHT, pitch) * Basis(Vector3.BACK, roll)
	var breathe := sin(_t * 2.4) * 0.015
	var tall := 1.0 + breathe - _squash * 0.3 - windup * 0.1
	var wide := 1.0 + _squash * 0.25 + windup * 0.1
	if born < 1.0:
		if tabletop: # set down on the board from above
			lift += pow(1.0 - born, 2.0) * 4.0
		else: # wells up out of the floor
			tall *= maxf(0.02, ease(born, 0.4))
			wide *= 1.0 + (1.0 - born) * 0.9
	mat.set_shader_parameter("dissolve", 0.0 if tabletop else (1.0 - born) * 0.8)
	_tilt.scale = Vector3(wide, maxf(0.02, tall), wide)
	_tilt.position.y = lift
	# Limbs. Carved pieces don't bend, but the weapon arm does the work.
	var step := 0.0 if tabletop else sin(_stride) * 0.75 * _walk
	_bend("leg_l", step)
	_bend("leg_r", -step)
	var held: bool = kind == "archer"
	_bend("arm_l", (-1.45 if held and (windup > 0.0 or swing >= 0.0) else -0.12) - step * 0.7 + (arm * 0.45 if kind in ["ghoul", "wraith", "brute"] else 0.0))
	_bend("arm_r", -0.12 + step * 0.7 + arm - windup * (2.1 if kind != "archer" else 1.2))
	if _parts.has("head"):
		_parts.head.rotation.x = -pitch * 0.6 + sin(_t * 1.7) * 0.03


func _bend(id: String, a: float) -> void:
	if _parts.has(id):
		_parts[id].rotation.x = a


func _dying(delta: float) -> void:
	var d := dead_t
	if look == StageLook.TABLETOP:
		# Tip, clack, one bounce, lie still, sink into the board.
		var k := minf(1.0, d / 0.3)
		var bounce := sin((d - 0.3) / 0.25 * PI) * 0.22 if d > 0.3 and d < 0.55 else 0.0
		var axis := Vector3(_fall.y, 0, -_fall.x)
		_tilt.basis = Basis(axis, k * k * 1.5 - bounce) * Basis(Vector3.UP, _yaw)
		_tilt.position = Vector3(_fall.x, 0, _fall.y) * 0.35 * k
		_tilt.position.y = 0.2 * k + sin(k * PI) * 0.4 - maxf(0.0, d - 1.7) * 1.6
	else:
		# Loses its shape and becomes the puddle.
		var k := minf(1.0, d / 0.45)
		_tilt.scale = Vector3(1.0 + k * 0.9, maxf(0.02, 1.0 - k * k * 1.05), 1.0 + k * 0.9)
		_tilt.position.y = 0.0
		mat.set_shader_parameter("dissolve", k * 0.85)
		visible = k < 1.0 or kind == "player"
