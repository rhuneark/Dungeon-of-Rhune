shader_type spatial;
// Everything solid on the 3D stage. STYLE is swapped by StageLook.material():
//   0 = Living Ink, 1 = Haunted Tabletop.
// Vertex data (see Sculpt): COLOR.rgb = colour (sRGB), COLOR.a = own glow,
// UV.x = material kind: 0 body, 1 floor, 2 stone, 3 wood, 4 rune.
render_mode ambient_light_disabled, cull_back;
#define STYLE 0

uniform sampler2D paint : hint_default_black, filter_linear, repeat_disable;
uniform vec2 map_size = vec2(42.0, 32.0); // tiles
uniform vec3 hero = vec3(0.0);
uniform vec4 cut = vec4(-1.0); // hero on screen (xy, px), view depth, radius px
uniform vec3 essence : source_color = vec3(1.0, 0.87, 0.68);
uniform vec3 accent : source_color = vec3(0.5, 0.45, 0.95);
// Per actor:
uniform vec3 tint : source_color = vec3(1.0);
uniform float flash = 0.0;
uniform float windup = 0.0;
uniform float dissolve = 0.0;
uniform float seed = 0.0;
uniform float glow_mul = 1.0;

varying vec3 wpos;
varying vec3 wnormal;
varying vec3 lpos;
varying float gloss;

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
	return noise(p) * 0.55 + noise(p * 2.03 + 7.1) * 0.29 + noise(p * 4.1 + 3.7) * 0.16;
}
float seg(vec2 p, vec2 a, vec2 b) {
	vec2 pa = p - a, ba = b - a;
	return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
/** Distance to the nearest joint, block id; g = which way its bevel leans. */
vec3 masonry(vec2 uv, vec2 size, float stagger, float bevel, out vec2 g) {
	float row = floor(uv.y / size.y);
	vec2 q = vec2(uv.x + hash(vec2(row, 3.1)) * size.x * stagger, uv.y) / size;
	vec2 id = floor(q), f = fract(q);
	vec2 e = min(f, 1.0 - f) * size;
	vec2 s = sign(f - 0.5);
	float d = min(e.x, e.y);
	g = (e.x < e.y ? vec2(s.x, 0.0) : vec2(0.0, s.y)) * (1.0 - smoothstep(0.0, bevel, d));
	return vec3(d, id);
}
float cap_off(float up, bool stone) { return stone && up > 0.6 ? 0.0 : 1.0; }
float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }

void vertex() {
	lpos = VERTEX;
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnormal = normalize(MODEL_NORMAL_MATRIX * NORMAL);
}

void fragment() {
	float mat = UV.x;
	bool is_floor = mat > 0.5 && mat < 1.5;
	bool is_stone = mat > 1.5 && mat < 2.5;
	bool is_wood = mat > 2.5 && mat < 3.5;
	bool is_rune = mat > 3.5;
	bool is_body = mat < 0.5;
	float t = TIME;

	// Look past whatever stands between the camera and the hero.
	if (cut.w > 0.0 && wpos.y > 0.25 && -VERTEX.z < cut.z - 0.9) {
		float r = distance(FRAGCOORD.xy, cut.xy) / cut.w;
		if (r < 1.0 && hash(floor(FRAGCOORD.xy)) > smoothstep(0.55, 1.0, r)) discard;
	}
	if (dissolve > 0.0) {
		if (noise(lpos.xy * 7.0 + lpos.z * 5.0 + seed) < dissolve) discard;
	}

	vec3 alb = pow(COLOR.rgb, vec3(2.2)) * tint;
	vec3 glow = alb * COLOR.a * 2.6 * glow_mul;
	vec3 N = normalize(wnormal);
	vec3 V = normalize((INV_VIEW_MATRIX * vec4(VIEW, 0.0)).xyz);
	gloss = 0.0;
#if STYLE == 1
	if (is_body || is_rune) { // cut with a knife: every plane is flat
		N = normalize((INV_VIEW_MATRIX * vec4(normalize(cross(dFdx(VERTEX), dFdy(VERTEX))), 0.0)).xyz);
		if (dot(N, V) < 0.0) N = -N;
	}
#endif

	// ---- surface relief
	vec3 raw = N;
	vec3 T = vec3(1, 0, 0), B = vec3(0, 0, 1);
	vec2 uv = wpos.xz;
	if (abs(N.y) < 0.6) {
		if (abs(N.x) > abs(N.z)) { uv = wpos.zy; T = vec3(0, 0, 1); } else { uv = wpos.xy; }
		B = vec3(0, 1, 0);
	}
	vec2 g = vec2(0.0);
	vec2 cell = vec2(0.0);
	float joint = 1.0;
	float wear = 0.5;
	if (is_floor || is_stone) {
#if STYLE == 1
		vec3 m = masonry(uv, is_floor ? vec2(2.0) : vec2(0.75, 0.4), is_floor ? 0.0 : 1.0, 0.09, g);
#else
		bool cap = is_stone && raw.y > 0.6;
		vec3 m = masonry(uv, is_floor ? vec2(2.4, 1.8) : (cap ? vec2(2.0, 1.0) : vec2(1.3, 0.62)), 1.0, 0.07, g);
#endif
		wear = fbm(uv * 1.3);
		joint = smoothstep(0.0, 0.055, m.x);
		cell = m.yz;
		vec2 lean = vec2(hash(cell + 1.7), hash(cell + 9.2)) - 0.5;
		float h0 = fbm(uv * 3.7);
		vec2 rough = vec2(fbm((uv + vec2(0.015, 0)) * 3.7) - h0, fbm((uv + vec2(0, 0.015)) * 3.7) - h0);
#if STYLE == 1
		N = normalize(N + (T * g.x + B * g.y) * 0.75 + (T * lean.x + B * lean.y) * 0.2 - (T * rough.x + B * rough.y) * 3.2);
		alb *= (0.72 + 0.46 * hash(cell)) * (0.75 + 0.5 * wear) * mix(0.12, 1.0, joint);
		alb *= 0.6 + 0.4 * smoothstep(0.0, 0.014, abs(fbm(uv * 1.05 + 31.0) - 0.5));
#else // quiet: big slabs, soft joints; the floor is a stage, not a pattern
		N = normalize(N + (T * g.x + B * g.y) * 0.5 + (T * lean.x + B * lean.y) * 0.07 - (T * rough.x + B * rough.y) * 0.9);
		alb *= (0.86 + 0.22 * hash(cell)) * (0.86 + 0.28 * wear) * mix(0.38, 1.0, joint);
#endif
	}

	// ---- the paint map: everything that happened on this floor
	float wet = 0.0;
	vec3 ink = vec3(0.0);
	if (is_floor && raw.y > 0.6) {
		vec2 at = wpos.xz;
#if STYLE == 0
		at += (vec2(noise(at * 1.1 + t * 0.12), noise(at.yx * 1.1 - t * 0.1)) - 0.5) * 0.5;
#endif
		vec2 pu = at / map_size;
		vec2 px = vec2(0.045) / map_size;
		vec3 p0 = texture(paint, pu).rgb;
#if STYLE == 0 // liquid: round off the brush marks
		for (int i = 0; i < 6; i++) {
			float a = float(i) * 1.0472;
			p0 += texture(paint, pu + vec2(cos(a), sin(a)) * px * 1.5).rgb;
		}
		p0 /= 7.0;
#endif
		#if STYLE == 0
		float bite = 0.16 + 0.16 * fbm(wpos.xz * 2.2);
#else
		float bite = 0.10 + 0.42 * smoothstep(0.35, 0.75, fbm(wpos.xz * 5.5)); // the edge dries first
#endif
		#if STYLE == 0
		ink = p0 * smoothstep(bite, bite + 0.3, peak(p0));
#else
		ink = p0 * smoothstep(bite, bite + 0.10, peak(p0));
#endif
		wet = peak(ink);
		vec2 ridge = vec2(peak(texture(paint, pu + vec2(px.x, 0)).rgb), peak(texture(paint, pu + vec2(0, px.y)).rgb)) - peak(p0);
		N = normalize(N - vec3(ridge.x, 0.0, ridge.y) * (STYLE == 0 ? 0.35 : 1.6) * smoothstep(0.0, 0.1, wet));
		ink = pow(ink, vec3(2.2));
	}

	vec3 ambient;
	float facing = clamp(dot(N, V), 0.0, 1.0);
	float edge = 1.0 - facing;
	float deep = smoothstep(0.0, -7.0, wpos.y);
#if STYLE == 0
	ambient = vec3(0.36, 0.38, 0.43) * (0.62 + 0.38 * N.y);
	if (is_body || is_rune) {
		// A dark core with one clean lit edge, and a slow current inside.
		vec3 hue = is_rune ? mix(alb, essence, 0.65) : alb;
		hue = mix(vec3(dot(hue, vec3(0.3, 0.6, 0.1))), hue, 0.78);
		float flow = noise(vec2(lpos.x * 2.4 + lpos.z * 2.0 + seed * 7.0, lpos.y * 2.0 - t * 0.45));
		float brush = smoothstep(0.13, 0.02, abs(flow - 0.52)) * (0.45 + 0.55 * facing);
		float rim = smoothstep(0.45, 0.9, edge);
		glow += hue * (brush * 0.5 + rim * 1.45) * (0.8 + windup * 2.4) * glow_mul;
		alb = hue * 0.3;
		gloss = 0.35;
	}
	if (is_wood) {
		alb *= 0.55 + 0.6 * fbm(vec2(uv.x * 1.2, uv.y * 11.0));
		gloss = 0.1;
	}
	if (is_stone || is_floor) {
		gloss = 0.10;
		// Dormant script wakes on a few stones, only where the hero stands.
		vec2 gc = uv / 0.4;
		vec2 gi = floor(gc), gf = fract(gc) - 0.5;
		float on = step(is_floor ? 0.8 : 0.86, hash(cell * 1.31 + 0.5)) * joint * cap_off(raw.y, is_stone) * step(-0.1, wpos.y);
		float h1 = hash(gi + 5.0), h2 = hash(gi + 2.0), side = h1 > 0.5 ? 1.0 : -1.0;
		float d1 = seg(gf, vec2(-0.12 * side, -0.4), vec2(-0.12 * side, 0.4));
		d1 = min(d1, seg(gf, vec2(-0.12 * side, 0.4 - h2 * 0.35), vec2(0.24 * side, 0.18 - h2 * 0.35)));
		if (h2 > 0.4) d1 = min(d1, seg(gf, vec2(-0.12 * side, -0.05), vec2(0.24 * side, h1 * 0.4 - 0.35)));
		if (h1 > 0.75) d1 = min(d1, seg(gf, vec2(0.24 * side, -0.35), vec2(0.24 * side, 0.3)));
		float glyph = smoothstep(0.09, 0.035, d1) * step(0.12, hash(gi));
		float wake = exp(-pow(distance(wpos.xz, hero.xz) / 2.7, 2.0));
		glow += accent * glyph * on * wake * 0.4 * (0.75 + 0.25 * sin(t * 1.7 + cell.x)) * (1.0 - deep);
	}
	// Spilled ink: near-black and wet, its colour only in the shallow edge.
	float shore = smoothstep(0.05, 0.4, wet) * (1.0 - smoothstep(0.4, 0.8, wet));
	alb = mix(alb, ink * 0.16, smoothstep(0.02, 0.2, wet));
	gloss = max(gloss, smoothstep(0.1, 0.4, wet) * 0.9);
	glow += ink * (0.09 + 0.22 * shore);
#else
	ambient = vec3(0.24, 0.17, 0.19) * (0.65 + 0.35 * N.y);
	if (is_wood) {
		float plank = floor(uv.y / 2.4);
		float ring = fbm(vec2(uv.x * 0.22 + plank * 9.0, uv.y * 3.2)) + 0.25 * fbm(vec2(uv.x * 0.9, uv.y * 17.0));
		alb *= mix(0.45, 1.5, smoothstep(0.35, 0.95, ring));
		alb *= smoothstep(0.0, 0.02, 0.5 - abs(fract(uv.y / 2.4) - 0.5)) * 0.6 + 0.4;
		gloss = 0.3;
	}
	if (is_floor || is_stone) {
		// Hand-painted: a dark wash in the joints, dry brush on the raised edges.
		float worn = smoothstep(0.16, 0.06, length(g) > 0.0 ? 0.05 : 0.2) * joint;
		alb = mix(alb, alb * 1.7 + 0.02, worn * 0.6 * (0.4 + 0.6 * noise(uv * 11.0)));
		gloss = 0.08;
	}
	if (is_body || is_rune) {
		alb *= 0.85 + 0.3 * noise(lpos.xz * 12.0 + lpos.y * 9.0);
		alb = mix(alb, min(alb * 1.5 + 0.03, vec3(1.0)), smoothstep(0.2, 0.9, N.y) * 0.6);
		gloss = 0.25;
		glow += alb * windup * 0.8;
		if (is_rune) glow += essence * 0.35;
	}
	alb = mix(alb, ink / max(peak(ink), 0.001) * 0.55, smoothstep(0.1, 0.4, wet));
	gloss = max(gloss, smoothstep(0.15, 0.5, wet) * 0.9);
#endif
	if (!is_floor) ambient *= 0.7 + 0.3 * smoothstep(0.0, 0.5, abs(wpos.y));

	glow += alb * ambient;
	float fade = 1.0;
#if STYLE == 0
	fade = exp(min(wpos.y, 0.0) / 3.2); // the drop swallows everything
	glow = mix(vec3(0.0), glow, fade);
#endif
	ALBEDO = mix(alb, vec3(0.0), max(1.0 - fade, flash));
	gloss *= fade;
	EMISSION = mix(glow, vec3(1.0), flash);
	NORMAL = normalize((VIEW_MATRIX * vec4(N, 0.0)).xyz);
}

void light() {
	float ndl = dot(NORMAL, LIGHT);
	float diff = max(ndl, 0.0) * 0.85 + max(ndl * 0.5 + 0.5, 0.0) * 0.15;
	vec3 c = LIGHT_COLOR * ATTENUATION / PI;
	DIFFUSE_LIGHT += c * diff;
	SPECULAR_LIGHT += c * pow(max(dot(NORMAL, normalize(LIGHT + VIEW)), 0.0), 38.0) * gloss * 0.8;
}
