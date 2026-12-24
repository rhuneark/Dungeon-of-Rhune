class_name Sculpt
extends RefCounted
## Carves meshes in code: turned shapes (lathe), limbs, balls, boxes. Units are
## tiles (1.0 = 32 world px), y is up, a figure faces +z. Every vertex carries
## its colour (alpha = how much it glows by itself) and a material kind that
## assets/shaders/lit.gdshader reads.

const BODY := 0.0
const FLOOR := 1.0
const STONE := 2.0
const WOOD := 3.0
const RUNE := 4.0

var st := SurfaceTool.new()
var xf := Transform3D.IDENTITY
var mat := BODY
var glow := 0.0
var count := 0


func _init(kind := BODY) -> void:
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	mat = kind


func _v(p: Vector3, n: Vector3, c: Color) -> void:
	st.set_color(Color(c.r, c.g, c.b, glow))
	st.set_uv(Vector2(mat, 0))
	st.set_normal((xf.basis * n).normalized())
	st.add_vertex(xf * p)
	count += 1


## Corners clockwise seen from outside.
func quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, col: Color) -> void:
	var n := (c - a).cross(b - a)
	if n.length_squared() < 1e-12:
		n = (d - a).cross(c - a)
	n = n.normalized()
	for p in [a, b, c, a, c, d]:
		_v(p, n, col)


## taper: size of the top relative to the bottom. The box stands on `at`.
func box(at: Vector3, size: Vector3, col: Color, taper := 1.0) -> Sculpt:
	var h := size * 0.5
	var t := taper
	var b0 := at + Vector3(-h.x, 0, -h.z)
	var b1 := at + Vector3(h.x, 0, -h.z)
	var b2 := at + Vector3(h.x, 0, h.z)
	var b3 := at + Vector3(-h.x, 0, h.z)
	var u := Vector3(0, size.y, 0)
	var t0 := at + u + Vector3(-h.x * t, 0, -h.z * t)
	var t1 := at + u + Vector3(h.x * t, 0, -h.z * t)
	var t2 := at + u + Vector3(h.x * t, 0, h.z * t)
	var t3 := at + u + Vector3(-h.x * t, 0, h.z * t)
	quad(t0, t1, t2, t3, col)
	quad(b3, b2, b1, b0, col)
	quad(t3, t2, b2, b3, col)
	quad(t1, t0, b0, b1, col)
	quad(t2, t1, b1, b2, col)
	quad(t0, t3, b3, b0, col)
	return self


## Turned on a lathe around y: profile = [Vector2(radius, height), ...] going up.
func lathe(at: Vector3, profile: Array, col: Color, seg := 12, squash := Vector2.ONE) -> Sculpt:
	for i in profile.size() - 1:
		var p: Vector2 = profile[i]
		var q: Vector2 = profile[i + 1]
		var slope := Vector2(q.y - p.y, p.x - q.x).normalized()
		for k in seg:
			var a0 := TAU * k / seg
			var a1 := TAU * (k + 1) / seg
			var d0 := Vector3(cos(a0) * squash.x, 0, sin(a0) * squash.y)
			var d1 := Vector3(cos(a1) * squash.x, 0, sin(a1) * squash.y)
			var n0 := d0 * slope.x + Vector3(0, slope.y, 0)
			var n1 := d1 * slope.x + Vector3(0, slope.y, 0)
			var a := at + d0 * p.x + Vector3(0, p.y, 0)
			var b := at + d1 * p.x + Vector3(0, p.y, 0)
			var c := at + d1 * q.x + Vector3(0, q.y, 0)
			var d := at + d0 * q.x + Vector3(0, q.y, 0)
			if p.x > 0.0001:
				_v(a, n0, col); _v(b, n1, col); _v(c, n1, col)
			if q.x > 0.0001:
				_v(a, n0, col); _v(c, n1, col); _v(d, n0, col)
	return self


## A tapering limb from a to b with rounded ends.
func limb(a: Vector3, b: Vector3, ra: float, rb: float, col: Color, seg := 7) -> Sculpt:
	var l := a.distance_to(b)
	if l < 0.0001:
		return self
	var y := (b - a) / l
	var x := y.cross(Vector3.RIGHT if absf(y.x) < 0.8 else Vector3.BACK).normalized()
	var keep := xf
	xf = xf * Transform3D(Basis(x, y, x.cross(y)), a)
	lathe(Vector3.ZERO, [Vector2(0, -ra * 0.8), Vector2(ra * 0.75, -ra * 0.45), Vector2(ra, 0), Vector2(rb, l), Vector2(rb * 0.7, l + rb * 0.5), Vector2(0, l + rb * 0.8)], col, seg)
	xf = keep
	return self


func spike(a: Vector3, b: Vector3, r: float, col: Color, seg := 5) -> Sculpt:
	return limb(a, b, r, 0.004, col, seg)


func ball(at: Vector3, r: Vector3, col: Color, seg := 10, rings := 6) -> Sculpt:
	var prof: Array = []
	for i in rings + 1:
		var a := PI * i / rings - PI / 2.0
		prof.append(Vector2(maxf(0.0, cos(a)), sin(a)))
	prof[0].x = 0.0
	prof[rings].x = 0.0
	var keep := xf
	xf = xf * Transform3D(Basis.from_scale(r), at)
	lathe(Vector3.ZERO, prof, col, seg)
	xf = keep
	return self


## An artist-made piece (Cast.bake), scaled per axis from its own size and turned
## with `turn()`. Greys count as stone, the rest as `kind`.
func model(path: String, at: Vector3, size: Vector3, yaw := 0.0, dye := Color.WHITE, stone := true) -> Sculpt:
	var b := Cast.bake("room/" + path)
	var box: AABB = b.box
	var foot := Vector3(box.get_center().x, box.position.y, box.get_center().z)
	var keep := xf
	var keep_kind := mat
	xf = xf * Transform3D(Basis(Vector3.UP, yaw).scaled_local(size), at)
	var turned := xf.basis.orthonormalized()
	for p in b.parts:
		for i in p[0].size():
			var c: Color = p[2][i]
			mat = STONE if stone and c.s < 0.28 else keep_kind
			var v: Vector3 = p[0][i] - foot
			c *= dye
			st.set_color(Color(c.r, c.g, c.b, glow))
			st.set_uv(Vector2(mat, 0))
			st.set_normal(turned * p[1][i])
			st.add_vertex(xf * v)
			count += 1
	xf = keep
	mat = keep_kind
	return self


## The same, uniformly scaled so its longest floor side (or height) is `span`.
func fit(path: String, at: Vector3, span: float, yaw := 0.0, dye := Color.WHITE, by_height := false, stone := true) -> Sculpt:
	var s: Vector3 = Cast.bake("room/" + path).box.size
	return model(path, at, Vector3.ONE * (span / (s.y if by_height else maxf(s.x, s.z))), yaw, dye, stone)


func lit(amount: float) -> Sculpt:
	glow = amount
	return self


func kind(k: float) -> Sculpt:
	mat = k
	return self


func turn(basis: Basis, at := Vector3.ZERO) -> Sculpt:
	xf = Transform3D(basis, at)
	return self


func reset() -> Sculpt:
	xf = Transform3D.IDENTITY
	return self


func mesh() -> ArrayMesh:
	if count == 0:
		return ArrayMesh.new()
	st.index()
	return st.commit()
