shader_type spatial;
// Everything solid in the two looks built from artist-made models. STYLE is
// swapped by StageLook.shader(): 0 = 32-Bit (pixel surfaces, dirt, hard light),
// 1 = Horde (clean chunky colour, soft two-step light, coloured rim).
// Rooms and props: COLOR.rgb = colour, COLOR.a = own glow, UV.x = material kind
// (Sculpt). Figures and gear: `skin` holds the colour, UV2 a rest-pose position.
render_mode ambient_light_disabled, cull_back;
#define STYLE 0

uniform sampler2D paint : hint_default_black, filter_linear, repeat_disable;
uniform sampler2D skin : source_color, filter_linear_mipmap;
uniform sampler2D tex_floor : source_color, filter_nearest, repeat_enable;
uniform sampler2D tex_brick : source_color, filter_nearest, repeat_enable;
uniform sampler2D tex_block : source_color, filter_nearest, repeat_enable;
uniform sampler2D tex_wood : source_color, filter_nearest, repeat_enable;
uniform sampler2D tex_grime : source_color, filter_nearest, repeat_enable;
uniform bool skinned = false;
uniform bool iron = false; // figures: replace the skin with rusted plate
uniform vec2 map_size = vec2(42.0, 32.0);
uniform vec3 hero = vec3(0.0);
uniform vec4 cut = vec4(-1.0);
uniform vec3 essence : source_color = vec3(1.0, 0.87, 0.68);
uniform vec3 accent : source_color = vec3(0.5, 0.45, 0.95);
uniform vec3 tint : source_color = vec3(1.0);
uniform float dye = 0.0; // 0 = tint multiplies, 1 = cloth is re-dyed to `tint`
uniform vec3 rim : source_color = vec3(0.6, 0.5, 1.0);
uniform float self_glow = 0.0;
uniform float flash = 0.0;
uniform float windup = 0.0;
uniform float dissolve = 0.0;
uniform float seed = 0.0;

varying vec3 wpos;
varying vec3 wnormal;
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
float luma(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnormal = normalize(MODEL_NORMAL_MATRIX * NORMAL);
}

void fragment() {
	float mat = skinned ? 0.0 : UV.x;
	bool is_floor = mat > 0.5 && mat < 1.5;
	bool is_stone = mat > 1.5 && mat < 2.5;
	bool is_wood = mat > 2.5 && mat < 3.5;
	bool is_rune = mat > 3.5;

	if (!skinned && cut.w > 0.0 && wpos.y > 0.25 && -VERTEX.z < cut.z - 0.9) {
		float r = distance(FRAGCOORD.xy, cut.xy) / cut.w;
		if (r < 1.0 && hash(floor(FRAGCOORD.xy)) > smoothstep(0.55, 1.0, r)) discard;
	}
	if (dissolve > 0.0 && hash(floor(UV2 * 14.0) + seed) < dissolve) discard;

	vec3 N = normalize(wnormal);
	vec3 V = normalize((INV_VIEW_MATRIX * vec4(VIEW, 0.0)).xyz);
	vec2 uv = wpos.xz;
	if (abs(N.y) < 0.6) uv = abs(N.x) > abs(N.z) ? vec2(wpos.z, -wpos.y) : vec2(wpos.x, -wpos.y);
	vec3 alb;
	vec3 glow = vec3(0.0);
	gloss = 0.0;
	if (skinned) {
		alb = texture(skin, UV).rgb;
		if (iron) alb = texture(tex_grime, UV2 * 0.55).rgb * mix(vec3(0.9), vec3(luma(alb)), 0.35) * 1.5;
		float sat = peak(alb) - min(alb.r, min(alb.g, alb.b));
		alb = mix(alb * mix(tint, vec3(1.0), step(0.01, dye)), tint * (0.12 + 1.9 * luma(alb)), dye * smoothstep(0.04, 0.16, sat));
		glow = alb * self_glow;
	} else {
		alb = pow(COLOR.rgb, vec3(2.2)) * tint;
		glow = alb * COLOR.a * 2.4;
	}
	float edge = 1.0 - clamp(dot(N, V), 0.0, 1.0);
	if (is_wood) alb = mix(vec3(1.35, 0.95, 0.62) * luma(alb), alb, 0.3); // oak, not lacquer

#if STYLE == 0
	vec3 ambient = vec3(0.13, 0.145, 0.19) * (0.7 + 0.3 * N.y);
	if (is_floor) {
		alb = texture(tex_floor, uv / 6.0).rgb;
		float l = luma(alb);
		// The floor is the stage: worn, brown-grey, quieter than who stands on it.
		alb = mix(vec3(l), alb, 0.45) * vec3(1.08, 0.97, 0.86);
		alb = mix(vec3(0.17, 0.155, 0.145), alb, 0.62) * (0.42 + 0.55 * noise(uv * 0.42)) * (0.75 + 0.35 * hash(floor(uv / 1.5) + 4.0));
	} else if (is_stone) {
		vec3 t = N.y > 0.6 ? texture(tex_block, uv / 4.0).rgb * 0.8 : texture(tex_brick, uv / 3.2).rgb;
		t = mix(vec3(luma(t)), t, 0.6) * vec3(1.06, 0.98, 0.9);
		alb = t * (0.95 + 1.0 * luma(alb));
		if (N.y < 0.6) alb *= mix(0.55, 1.0, smoothstep(0.0, 1.1, wpos.y)); // damp at the foot
	} else if (is_wood) {
		alb *= 0.35 + 2.6 * luma(texture(tex_wood, uv / 2.2).rgb);
	} else if (skinned) {
		// Dirt and wear on every surface, less candy in the colours.
		alb = pow(mix(vec3(luma(alb)), alb, 0.85), vec3(1.3)) * 1.1;
		if (!iron) alb *= 0.72 + 1.0 * luma(texture(tex_grime, UV2 * 0.6 + seed * 0.13).rgb);
		alb *= mix(0.55, 1.1, smoothstep(0.0, 1.4, UV2.y)); // muddy boots
	} else if (!is_rune) {
		alb = mix(vec3(luma(alb)), alb, 0.8) * (0.4 + 2.0 * luma(texture(tex_grime, uv / 1.6).rgb));
	}
	glow += skinned ? alb * windup * 0.9 : vec3(0.0);
	if (skinned) glow += rim * smoothstep(0.62, 0.95, edge) * 0.12 + alb * 0.10;
#else
	vec3 ambient = vec3(0.30, 0.26, 0.44) * (0.75 + 0.35 * N.y);
	if (is_floor || is_stone) {
		// Painted stone: broad brushed patches, light tops, dark cool feet.
		float brush = noise(uv * 0.28 + 4.0);
		float l = luma(alb);
		alb = mix(vec3(0.135, 0.17, 0.25), vec3(0.23, 0.185, 0.26), smoothstep(0.25, 0.8, brush)) * (0.35 + l * 2.1);
		alb *= 0.9 + 0.16 * hash(floor(wpos.xz / 2.0));
		alb *= 0.93 + 0.12 * noise(uv * vec2(5.0, 7.0));
		if (is_stone && N.y < 0.6) alb *= mix(0.42, 1.12, smoothstep(0.0, 2.4, wpos.y));
		if (is_stone && N.y > 0.6) alb *= 1.15;
	} else if (is_wood) {
		alb *= 0.8 + 0.4 * noise(uv * vec2(9.0, 1.4));
	} else if (skinned) {
		alb = mix(vec3(luma(alb)), alb, 1.25);
		alb *= mix(0.62, 1.08, smoothstep(0.0, 1.5, UV2.y)); // painted gradient, feet to head
		gloss = iron ? 0.4 : 0.12;
	}
	if (skinned) glow += rim * smoothstep(0.55, 0.85, edge) * 0.55 + alb * windup * 1.3;
#endif
	if (is_rune) glow += mix(alb, essence, 0.5) * 0.9;

	// What happened on this floor stays on it.
	if (is_floor && N.y > 0.6) {
		vec3 p = texture(paint, wpos.xz / map_size).rgb;
		float bite = 0.1 + 0.3 * noise(wpos.xz * 4.0);
		float wet = smoothstep(bite, bite + 0.12, peak(p));
		vec3 col = pow(p / max(peak(p), 0.001), vec3(2.2));
#if STYLE == 0
		alb = mix(alb, col * (0.06 + 0.5 * luma(alb)), wet * 0.9);
#else
		alb = mix(alb, col * 0.45, wet * 0.75);
		glow += col * wet * 0.10;
#endif
		gloss = max(gloss, wet * 0.6);
	}
	if (!is_floor) ambient *= 0.65 + 0.35 * smoothstep(0.0, 0.5, abs(wpos.y));
	float fade = exp(min(wpos.y, 0.0) / 1.6);
	glow = (glow + alb * ambient) * fade;
	ALBEDO = mix(alb, vec3(0.0), max(1.0 - fade, flash));
	EMISSION = mix(glow, vec3(1.0), flash);
	NORMAL = normalize((VIEW_MATRIX * vec4(N, 0.0)).xyz);
}

void light() {
	float ndl = dot(NORMAL, LIGHT);
#if STYLE == 0
	float diff = max(ndl, 0.0);
#else
	float diff = smoothstep(-0.05, 0.25, ndl) * 0.55 + smoothstep(0.35, 0.75, ndl) * 0.45;
#endif
	vec3 c = LIGHT_COLOR * ATTENUATION / PI * (skinned ? (STYLE == 0 ? 0.62 : 0.66) : 1.0); // nobody burns out under their own light
	DIFFUSE_LIGHT += c * diff;
	SPECULAR_LIGHT += c * pow(max(dot(NORMAL, normalize(LIGHT + VIEW)), 0.0), 30.0) * gloss;
}
