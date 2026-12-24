class_name Cast
## The artist-made models (assets/models, credits there): who plays whom, what
## they hold and which clips they use; and the loading, cached. ModelView poses
## them; `bake()` turns room pieces into Sculpt geometry.

const DIR := "res://assets/models/"

## model, height on the stage (tiles), what is in the hands, clips and at which
## share of the attack clip the blow lands. `hide`: mesh names left out.
const KINDS := {
	"skeleton": {"model": "skeleton_minion", "h": 1.6, "r": "bone_blade", "l": "", "attack": "Melee_1H_Attack_Chop", "walk": "Skeletons_Walking", "idle": "Skeletons_Idle", "die": "Skeletons_Death", "blood": "#9a8a68", "bones": true},
	"archer": {"model": "skeleton_rogue", "h": 1.62, "r": "bone_crossbow", "l": "", "attack": "Ranged_2H_Shoot", "walk": "Walking_A", "idle": "Skeletons_Idle", "die": "Skeletons_Death", "hit": 0.2, "blood": "#9a8a68", "bones": true, "tint": "#7d8a45", "dye": 1.0},
	"ghoul": {"model": "barbarian", "h": 1.32, "r": "", "l": "", "attack": "Melee_Unarmed_Attack_Punch_A", "walk": "Running_B", "idle": "Idle_B", "die": "Death_A", "blood": "#6a1a12", "tint": "#86a86a", "hide": ["BearHat"], "stoop": 0.45},
	"brute": {"model": "mannequin_large", "h": 2.15, "r": "", "l": "", "attack": "Melee_Unarmed_Smash", "walk": "Walking_A", "idle": "Idle_A", "die": "Death_A", "blood": "#3a2a22", "iron": true, "own_clips": true},
	"cultist": {"model": "rogue_hooded", "h": 1.72, "r": "bone_staff", "l": "", "attack": "Ranged_Magic_Shoot", "walk": "Walking_A", "idle": "Idle_A", "die": "Death_A", "blood": "#7a1016", "tint": "#c22a22", "dye": 1.0},
	"wraith": {"model": "skeleton_mage", "h": 1.8, "r": "", "l": "", "attack": "Ranged_Magic_Shoot", "walk": "Ranged_Magic_Spellcasting", "idle": "Ranged_Magic_Spellcasting", "die": "Skeletons_Death", "blood": "#2c6a80", "tint": "#3fb4e8", "dye": 1.0, "glow": 0.12, "floats": true},
	"warden": {"model": "skeleton_warrior", "h": 3.0, "r": "axe_2handed", "l": "bone_shield_large_a", "attack": "Melee_1H_Attack_Chop", "walk": "Walking_A", "idle": "Skeletons_Idle", "die": "Skeletons_Death", "blood": "#8a6a30", "bones": true},
}
const HERO := {"h": 1.72, "l": "", "walk": "Running_A", "idle": "Idle_A", "die": "Death_A", "blood": "#8a1418"}
const HERO_BODY := {"bow": "ranger", "wand": "mage", "staff": "mage", "scepter": "mage"}
const FOLK := ["ranger", "mage", "barbarian", "rogue", "knight", "rogue_hooded"]
## Figures.weapon_shape → [model, attack clip, share where it lands]
const GEAR := {
	"sword": ["sword_1handed", "Melee_1H_Attack_Slice_Diagonal", 0.42], "greatsword": ["sword_2handed", "Melee_2H_Attack_Slice", 0.45],
	"axe": ["axe_1handed", "Melee_1H_Attack_Chop", 0.45], "waraxe": ["axe_2handed", "Melee_2H_Attack_Chop", 0.45],
	"mace": ["mace", "Melee_1H_Attack_Chop", 0.45], "maul": ["maul", "Melee_2H_Attack_Chop", 0.45],
	"dagger": ["dagger", "Melee_1H_Attack_Stab", 0.4], "spear": ["spear", "Melee_1H_Attack_Stab", 0.4],
	"bow": ["bow_with_string", "Ranged_Bow_Release", 0.25], "wand": ["wand", "Ranged_Magic_Shoot", 0.35],
	"staff": ["staff", "Ranged_Magic_Shoot", 0.35], "scepter": ["wand", "Ranged_Magic_Shoot", 0.35],
	"": ["", "Melee_Unarmed_Attack_Punch_A", 0.4],
}

static var _scenes := {}
static var _meshes := {}
static var _clips: AnimationLibrary
static var _baked := {}


static func scene(path: String) -> Node3D:
	if not _scenes.has(path):
		_scenes[path] = load(DIR + path + ".glb")
	return _scenes[path].instantiate()


static func part_of(kind: String, weapon: String, offhand: String) -> Dictionary:
	if KINDS.has(kind):
		return KINDS[kind]
	var d := HERO.duplicate()
	d.r = ""
	if kind.begins_with("npc:"):
		d.model = FOLK[absi(hash(kind)) % FOLK.size()]
		d.attack = "Interact"
		return d
	var g: Array = GEAR.get(weapon, GEAR[""])
	d.model = HERO_BODY.get(weapon, "knight")
	d.attack = g[1]
	d.hit = g[2]
	d["l" if weapon == "bow" else "r"] = g[0]
	if offhand == "shield":
		d.l = "shield_badge_color"
	elif offhand == "tome":
		d.l = "spellbook_open"
	return d


## The mesh again with a smooth normal per point (in TANGENT, for the outline)
## and its rest-pose position (in UV2, for dirt that sticks to the body).
static func prepared(m: Mesh, xf := Transform3D.IDENTITY) -> ArrayMesh:
	if _meshes.has(m):
		return _meshes[m]
	var out := ArrayMesh.new()
	for s in m.get_surface_count():
		var a := m.surface_get_arrays(s)
		var pos: PackedVector3Array = a[Mesh.ARRAY_VERTEX]
		var nor: PackedVector3Array = a[Mesh.ARRAY_NORMAL]
		var sum := {}
		for i in pos.size():
			var k := pos[i].snappedf(0.001)
			sum[k] = sum.get(k, Vector3.ZERO) + nor[i]
		var tan := PackedFloat32Array()
		var uv2 := PackedVector2Array()
		for i in pos.size():
			var n: Vector3 = sum[pos[i].snappedf(0.001)]
			n = n.normalized() if n.length() > 0.01 else nor[i]
			tan.append_array([n.x, n.y, n.z, 1.0])
			var p := xf * pos[i]
			uv2.append(Vector2(p.x + p.z * 0.71, p.y))
		a[Mesh.ARRAY_TANGENT] = tan
		a[Mesh.ARRAY_TEX_UV2] = uv2
		out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	_meshes[m] = out
	return out


static func skin_of(m: Mesh) -> Texture2D:
	for s in m.get_surface_count():
		var mat := m.surface_get_material(s) as BaseMaterial3D
		if mat and mat.albedo_texture:
			return mat.albedo_texture
	return null


## Every clip of the medium rig, re-addressed from the clip files' nodes to the
## characters' bones. Scale tracks go, so ModelView can set proportions.
static func clips() -> AnimationLibrary:
	if _clips:
		return _clips
	_clips = AnimationLibrary.new()
	for f in ["clips/rig_medium_clips", "clips/rig_medium_skeleton_clips"]:
		var s := scene(f)
		var player: AnimationPlayer = s.find_children("*", "AnimationPlayer", true, false)[0]
		for n in player.get_animation_list():
			var a: Animation = player.get_animation(n).duplicate(true)
			for t in range(a.get_track_count() - 1, -1, -1):
				if a.track_get_type(t) == Animation.TYPE_SCALE_3D:
					a.remove_track(t)
					continue
				var p := a.track_get_path(t)
				var bone := String(p.get_name(p.get_name_count() - 1))
				if bone.ends_with("_l") or bone.ends_with("_r"):
					bone = bone.left(-2) + "." + bone.right(1)
				a.track_set_path(t, NodePath("Rig_Medium/Skeleton3D:" + bone))
			_clips.add_animation(n, a)
		s.free()
	return _clips


# --------------------------------------------------------------- room pieces
## A room piece as loose triangles: [[points, normals, colours, is_stone], ...]
## standing on y = 0, centred, as its maker built it. Colours come from its
## materials (or its texture), so everything draws with the one room material.
static func bake(path: String) -> Dictionary:
	if _baked.has(path):
		return _baked[path]
	var root := scene(path)
	var parts: Array = []
	var box := AABB()
	for mi in root.find_children("*", "MeshInstance3D", true, false):
		var xf := Transform3D.IDENTITY
		var n: Node = mi
		while n is Node3D:
			xf = n.transform * xf
			n = n.get_parent()
		var m: Mesh = mi.mesh
		for s in m.get_surface_count():
			var a := m.surface_get_arrays(s)
			var mat := m.surface_get_material(s) as BaseMaterial3D
			var flat := mat.albedo_color if mat else Color.WHITE
			var img: Image = null
			if mat and mat.albedo_texture:
				img = mat.albedo_texture.get_image()
				if img.is_compressed():
					img.decompress()
			var idx: PackedInt32Array = a[Mesh.ARRAY_INDEX] if a[Mesh.ARRAY_INDEX] != null else PackedInt32Array(range(a[Mesh.ARRAY_VERTEX].size()))
			var pos := PackedVector3Array()
			var nor := PackedVector3Array()
			var col := PackedColorArray()
			for i in idx:
				var p: Vector3 = xf * a[Mesh.ARRAY_VERTEX][i]
				box = AABB(p, Vector3.ZERO) if box.size == Vector3.ZERO and parts.is_empty() and pos.is_empty() else box.expand(p)
				pos.append(p)
				nor.append((xf.basis * a[Mesh.ARRAY_NORMAL][i]).normalized())
				if img:
					var uv: Vector2 = a[Mesh.ARRAY_TEX_UV][i]
					col.append(flat * img.get_pixel(clampi(int(uv.x * img.get_width()), 0, img.get_width() - 1), clampi(int(uv.y * img.get_height()), 0, img.get_height() - 1)))
				else:
					col.append(flat)
			parts.append([pos, nor, col])
	root.free()
	_baked[path] = {"parts": parts, "box": box}
	return _baked[path]
