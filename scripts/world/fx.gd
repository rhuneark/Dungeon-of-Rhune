class_name Fx
extends Node2D
## Floating text over the stage: damage numbers and short messages, pinned to a
## point above the floor so they stay put while the camera moves. (Sparks,
## flashes and splashes are the Stage's.)

const FONT_BODY := preload("res://assets/fonts/jersey10.woff2")

var stage: Stage
var _items: Array = [] # {label, at (floor px), h (tiles), t, life, rise, dx}


static func pixel_label(text: String, color: Color, size := 10, outline := 2) -> Label:
	var l := Label.new()
	l.text = text
	var ls := LabelSettings.new()
	ls.font = FONT_BODY
	ls.font_size = size
	ls.font_color = color
	ls.outline_size = outline
	ls.outline_color = Color.BLACK
	l.label_settings = ls
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


func _add(l: Label, at: Vector2, h: float, life: float, rise: float, dx: float) -> void:
	add_child(l)
	l.reset_size()
	_items.append({"label": l, "at": at, "h": h, "t": 0.0, "life": life, "rise": rise, "dx": dx})
	_pin(_items.back())


## at: floor position; h: how high above it, in tiles.
func float_text(text: String, color: Color, at: Vector2, h := 1.8) -> void:
	_add(pixel_label(text, color), at, h, 1.4, 30.0, 0.0)


## A damage number that hops up and fades (crits bigger and gold).
func number(at: Vector2, h: float, value: float, crit := false, color := Color(Palette.BONE)) -> void:
	_add(pixel_label(str(roundi(value)) + ("!" if crit else ""), Color(Palette.RARE) if crit else color, 20 if crit else 10, 2), at, h, 0.65, 16.0, randf_range(-6, 6))


func _pin(i: Dictionary) -> void:
	var l: Label = i.label
	var k: float = i.t / i.life
	var p := stage.screen(i.at, i.h) / View.ui_scale
	l.position = (p - Vector2(l.size.x / 2.0 - i.dx, l.size.y + i.rise * (1.0 - pow(1.0 - k, 2.0)))).round()
	l.modulate.a = 1.0 - smoothstep(0.6, 1.0, k)


func _process(delta: float) -> void:
	for n in range(_items.size() - 1, -1, -1):
		var i: Dictionary = _items[n]
		i.t += delta
		if i.t >= i.life:
			i.label.queue_free()
			_items.remove_at(n)
		else:
			_pin(i)
