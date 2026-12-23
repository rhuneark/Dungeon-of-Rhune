class_name StageLook
## The two art directions. Same stage, same rules, different world: change a
## number here and the whole look follows. The surface work is in
## assets/shaders/lit.gdshader (STYLE 0 / 1).

const INK := 0
const TABLETOP := 1
const NAMES := ["Living Ink", "Haunted Tabletop"]

const STYLES := [
	{ # ink: moonlit violet stone; everything alive is a glowing brushstroke
		"background": Color(0.008, 0.006, 0.02), "floor": Color("#4c4e62"), "stone": Color("#53556c"), "wood": Color("#5b4a5e"),
		"accent": Color("#8b7cf6"), "sun": Color("#b9b4ff"), "sun_energy": 2.2, "sun_dir": Vector3(-0.75, -1.0, -0.25),
		"hero_energy": 3.4, "hero_range": 9.5, "hero_shadow": true, "vignette": 0.75,
		"tall": 3.1, "low": 0.45, "splat": 1.2, "fade": 0.035,
	},
	{ # tabletop: warm candlelight on painted tiles, on a real table
		"background": Color(0.03, 0.014, 0.008), "floor": Color("#a2947c"), "stone": Color("#9a9184"), "wood": Color("#8a5a33"),
		"accent": Color("#ffb545"), "sun": Color("#ffb468"), "sun_energy": 0.0, "sun_dir": Vector3(0, -1, 0),
		"hero_energy": 0.9, "hero_range": 5.0, "hero_shadow": false, "vignette": 0.6,
		"tall": 2.3, "low": 0.32, "splat": 1.05, "fade": 0.02,
	},
]

static var _shaders := {}


static func style(look: int) -> Dictionary:
	return STYLES[clampi(look, 0, STYLES.size() - 1)]


## The lit shader compiled for one style.
static func shader(look: int) -> Shader:
	if not _shaders.has(look):
		var src: Shader = load("res://assets/shaders/lit.gdshader")
		var sh := Shader.new()
		sh.code = src.code.replace("#define STYLE 0", "#define STYLE %d" % look)
		_shaders[look] = sh
	return _shaders[look]


static func glow(shape: int, color: Color, strength := 1.0) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://assets/shaders/glow.gdshader")
	m.set_shader_parameter("shape", shape)
	m.set_shader_parameter("color", color)
	m.set_shader_parameter("strength", strength)
	m.set_shader_parameter("seed", randf() * 20.0)
	return m


# ------------------------------------------------------------- the build
const ELEMENTS := {"fire": Color("#ff7a2a"), "cold": Color("#6fd0ff"), "lightning": Color("#ffe14a"), "poison": Color("#7fe04a"), "void": Color("#b05cff")}
const PLAIN := Color("#ffdfae")


## The colour of the light the hero carries: the elements their gear deals.
static func essence(sheet: Dictionary) -> Color:
	var best := PLAIN
	var most := 0.0
	var adds: Dictionary = sheet.get("adds", {})
	for t in adds:
		var v := float(adds[t][0]) + float(adds[t][1])
		if v > most and ELEMENTS.has(t):
			most = v
			best = ELEMENTS[t]
	return best


## One mote per boon held (the newest six), in the colour of the room it came from.
static func motes(e: Dictionary) -> Array:
	var out: Array = []
	var boons: Dictionary = e.get("boons", {})
	for id in boons:
		for r in Expeditions.ROOMS:
			if Expeditions.ROOMS[r].boon == id:
				for k in mini(2, int(boons[id])):
					out.append(Color(String(Expeditions.ROOMS[r].color)))
				break
	return out.slice(-6)
