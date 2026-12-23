extends Node
## Scaling and the look. The window renders at native resolution (no stretch);
## the stage camera frames the world from `world_zoom` (device px per world px,
## ~480 world px visible vertically) and the UI CanvasLayer scales by
## `ui_scale` (UI canvas >= 690x430 UI px). Whole numbers keep pixel art crisp;
## 1.5x is used only for mid-size windows (645–860 px tall) so text stays
## readable on small laptops. Players can override both in Options.

signal changed
## The art direction was switched (StageLook.INK / TABLETOP).
signal look_changed

const WORLD_TARGET_H := 480.0
const UI_TARGET_H := 540.0
const UI_MIN_H := 430.0
const UI_MIN_W := 690.0
const UI_SCALE_CHOICES: Array[float] = [1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 6.0]
const ZOOM_CHOICES: Array[int] = [1, 2, 3, 4, 5, 6]
const PREFS_PATH := "user://view.cfg"

var device_size := Vector2i(1600, 900)
var ui_scale := 2.0
var world_zoom := 2
## UI canvas size in UI px.
var ui_size := Vector2(800, 450)
## Player overrides: 0 = auto.
var pref_ui := 0.0
var pref_zoom := 0
## Which look the stage wears, and 3D quality (-1 = auto, 0 low, 1 medium, 2 high).
var look := 0
var pref_quality := -1
var _auto_quality := 2
var _slow := 0.0


func _ready() -> void:
	var cfg := ConfigFile.new()
	if cfg.load(PREFS_PATH) == OK:
		pref_ui = float(cfg.get_value("view", "ui", 0.0))
		pref_zoom = int(cfg.get_value("view", "zoom", 0))
		look = clampi(int(cfg.get_value("view", "look", 0)), 0, 1)
		pref_quality = int(cfg.get_value("view", "quality", -1))
	get_window().size_changed.connect(_apply)
	_apply()


static func auto_ui_scale(w: float, h: float) -> float:
	var fits := func(s: float) -> bool: return h / s >= UI_MIN_H and w / s >= UI_MIN_W
	var s := maxf(1.0, roundf(h / UI_TARGET_H))
	while s > 1.0 and not fits.call(s):
		s -= 1.0
	if s == 1.0 and fits.call(1.5):
		s = 1.5
	return s


static func auto_zoom(h: float) -> int:
	return maxi(1, roundi(h / WORLD_TARGET_H))


func _apply() -> void:
	device_size = get_window().size
	world_zoom = pref_zoom if pref_zoom > 0 else auto_zoom(device_size.y)
	ui_scale = pref_ui if pref_ui > 0.0 else auto_ui_scale(device_size.x, device_size.y)
	ui_size = Vector2(floorf(device_size.x / ui_scale), floorf(device_size.y / ui_scale))
	changed.emit()


func set_prefs(ui: float, zoom: int) -> void:
	pref_ui = ui
	pref_zoom = zoom
	_store()
	_apply()


func set_look(l: int) -> void:
	if l == look:
		return
	look = l
	_store()
	look_changed.emit()
	changed.emit()


func set_quality(q: int) -> void:
	pref_quality = q
	_auto_quality = 2
	_slow = 0.0
	_store()
	changed.emit()


func _store() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("view", "ui", pref_ui)
	cfg.set_value("view", "zoom", pref_zoom)
	cfg.set_value("view", "look", look)
	cfg.set_value("view", "quality", pref_quality)
	cfg.save(PREFS_PATH)


# ------------------------------------------------------------- 3D quality
func quality() -> int:
	return pref_quality if pref_quality >= 0 else _auto_quality


## Share of the window's resolution the 3D world is drawn at (the UI never drops).
func render_scale() -> float:
	return [0.5, 0.75, 1.0][quality()]


## On auto, two solid seconds under ~35 fps step the quality down once.
func report_frame(delta: float) -> void:
	if pref_quality >= 0 or _auto_quality == 0 or delta > 0.5:
		return
	_slow = _slow + delta if delta > 0.028 else maxf(0.0, _slow - delta * 2.0)
	if _slow > 2.0:
		_slow = 0.0
		_auto_quality -= 1
		changed.emit()
