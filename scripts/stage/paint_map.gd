class_name PaintMap
extends SubViewport
## What the floor remembers: every hit and kill splashes onto this texture (48
## px per tile, laid over the whole room) and stays, drying slowly.

const PX := 48.0

var canvas: Splats
var _dry := 0.0
var fade := 0.03


func setup(tiles: Vector2i, fade_amount: float) -> void:
	size = tiles * int(PX)
	fade = fade_amount
	disable_3d = true
	transparent_bg = false
	render_target_clear_mode = SubViewport.CLEAR_MODE_ONCE
	render_target_update_mode = SubViewport.UPDATE_ONCE
	canvas = Splats.new()
	add_child(canvas)
	canvas.wipe = 1.0
	canvas.area = Vector2(size)


## at: tiles. dir: which way it was thrown (ZERO = straight down).
func splat(at: Vector2, radius: float, color: Color, dir := Vector2.ZERO) -> void:
	canvas.queue.append([at * PX, radius * PX, color, dir])


func _process(delta: float) -> void:
	_dry += delta
	if _dry > 2.5:
		_dry = 0.0
		canvas.wipe = maxf(canvas.wipe, fade)
	if not canvas.queue.is_empty() or canvas.wipe > 0.0:
		canvas.queue_redraw()
		render_target_update_mode = SubViewport.UPDATE_ONCE


class Splats extends Node2D:
	var queue: Array = []
	var wipe := 0.0
	var area := Vector2.ZERO

	func _draw() -> void:
		if wipe > 0.0:
			draw_rect(Rect2(Vector2.ZERO, area), Color(0, 0, 0, wipe))
			wipe = 0.0
		for q in queue:
			_splat(q[0], q[1], q[2], q[3])
		queue.clear()

	func _splat(at: Vector2, r: float, col: Color, dir: Vector2) -> void:
		var pts := PackedVector2Array()
		var n := 40
		var p1 := randf() * TAU
		var p2 := randf() * TAU
		var p3 := randf() * TAU
		for i in n:
			var a := TAU * i / n
			var d := Vector2.from_angle(a)
			var reach := r * (0.56 + 0.13 * sin(a * 2.0 + p1) + 0.10 * sin(a * 3.0 + p2) + 0.07 * sin(a * 5.0 + p3)) # a pool, not a shard
			if dir != Vector2.ZERO:
				reach *= 1.0 + maxf(0.0, d.dot(dir)) * 0.9
			pts.append(at + d * reach)
		draw_colored_polygon(pts, Color(col, 0.94))
		for i in 3: # uneven, layered
			draw_circle(at + Vector2.from_angle(randf() * TAU) * r * 0.3, r * randf_range(0.1, 0.26), col.lightened(0.22) if i % 2 == 0 else col.darkened(0.3))
		for i in 5: # thrown drops
			var a := randf() * TAU
			if dir != Vector2.ZERO:
				a = dir.angle() + randfn(0.0, 0.5)
			var far := r * randf_range(0.9, 2.1)
			draw_circle(at + Vector2.from_angle(a) * far, r * randf_range(0.04, 0.13), col)
		if dir != Vector2.ZERO: # streaks
			for i in 2:
				var off := dir.orthogonal() * randf_range(-0.3, 0.3) * r
				draw_line(at + off, at + off + dir * r * randf_range(1.2, 2.3), Color(col, 0.85), maxf(1.0, r * randf_range(0.07, 0.12)))
