class_name StageLook
## The art directions. GRIT and HORDE play with artist-made models (Cast);
## INK and TABLETOP are the older code-sculpted ones. Same stage, same rules, different world: change a
## number here and the whole look follows. The surface work is in
## assets/shaders/lit.gdshader (STYLE 0 / 1).

const GRIT := 0
const HORDE := 1
const INK := 2
const TABLETOP := 3
const NAMES := ["32-Bit", "Horde", "Living Ink", "Haunted Tabletop"]

const STYLES := [
	{ # 32-bit: torchlit filth, drawn small in a few dozen colours
		"background": Color.BLACK, "floor": Color("#808080"), "stone": Color("#8a8a8a"), "wood": Color("#7a5432"),
		"accent": Color("#c8742c"), "sun": Color("#a7aec8"), "sun_energy": 1.7, "sun_dir": Vector3(-0.75, -1.0, -0.25),
		"hero_energy": 5.0, "hero_range": 9.0, "hero_shadow": true, "vignette": 0.75,
		"tall": 3.4, "low": 0.5, "splat": 0.9, "fade": 0.006,
	},
	{ # horde: bright chunky figures on cool violet stone, loud effects
		"background": Color.BLACK, "floor": Color("#77738a"), "stone": Color("#8d89a0"), "wood": Color("#a5653a"),
		"accent": Color("#58e0d0"), "sun": Color("#e4dcff"), "sun_energy": 2.6, "sun_dir": Vector3(-0.8, -1.0, -0.2),
		"hero_energy": 2.4, "hero_range": 9.0, "hero_shadow": false, "vignette": 0.5,
		"tall": 3.2, "low": 0.5, "splat": 1.0, "fade": 0.05,
	},
	{ # ink: quiet moonlit slate; the living are dark ink with one clean lit edge
		"background": Color.BLACK, "floor": Color("#5d5e63"), "stone": Color("#73747a"), "wood": Color("#6a5647"),
		"accent": Color(Palette.RHUNE), "sun": Color("#c3cde0"), "sun_energy": 2.0, "sun_dir": Vector3(-0.75, -1.0, -0.25),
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


static func modelled(look: int) -> bool:
	return look <= HORDE


## Textures the handmade shader paints surfaces with.
static func surfaces(m: ShaderMaterial) -> void:
	for p in [["tex_floor", "plate"], ["tex_brick", "stone"], ["tex_block", "wall"], ["tex_wood", "wood"], ["tex_grime", "wall"]]:
		m.set_shader_parameter(p[0], load("res://assets/art/surface/%s.png" % p[1]))


static func style(look: int) -> Dictionary:
	return STYLES[clampi(look, 0, STYLES.size() - 1)]


## The lit shader compiled for one style.
static func shader(look: int) -> Shader:
	if not _shaders.has(look):
		var src: Shader = load("res://assets/shaders/%s.gdshader" % ("handmade" if modelled(look) else "lit"))
		var sh := Shader.new()
		sh.code = src.code.replace("#define STYLE 0", "#define STYLE %d" % (look % 2))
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
