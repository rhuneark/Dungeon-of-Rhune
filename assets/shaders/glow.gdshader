shader_type spatial;
// Light you can see: flames, beams, rings, bolts. Additive, unlit.
// COLOR.rgb = tint, COLOR.a = strength. shape: 0 plain, 1 flame, 2 floor ring,
// 3 beam, 4 soft ball, 5 floor sigil, 6 portal.
// The alpha is multiplied into the colour and ALPHA stays 1. Don't change that:
// after drawing a surface under two shadowed lights, the Compatibility renderer
// (4.7) can leave its blending at "add, ignore alpha", and any glow drawn next
// would show as a solid square.
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;

uniform vec3 color : source_color = vec3(1.0);
uniform float strength = 1.0;
uniform int shape = 0;
uniform float seed = 0.0;
varying vec3 lp;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float seg(vec2 p, vec2 a, vec2 b) {
	vec2 pa = p - a, ba = b - a;
	return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

void vertex() {
	lp = VERTEX;
	if (shape == 1 || shape == 3 || shape == 4) { // face the camera (1, 3: upright)
		vec3 right = INV_VIEW_MATRIX[0].xyz;
		vec3 up = shape == 4 ? INV_VIEW_MATRIX[1].xyz : vec3(0.0, 1.0, 0.0);
		vec3 s = vec3(length(MODEL_MATRIX[0].xyz), length(MODEL_MATRIX[1].xyz), 1.0);
		vec3 w = MODEL_MATRIX[3].xyz + right * VERTEX.x * s.x + up * VERTEX.y * s.y;
		if (shape == 1) w += normalize(INV_VIEW_MATRIX[3].xyz - w) * 0.25;
		VERTEX = (inverse(MODEL_MATRIX) * vec4(w, 1.0)).xyz;
	}
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float a = 1.0;
	vec3 c = color;
	if (shape == 1) {
		float y = 1.0 - UV.y;
		float n = noise(vec2(p.x * 2.5 + seed, y * 3.0 - TIME * 3.4 + seed));
		p.x += (n - 0.5) * y * 1.1;
		float w = mix(0.62, 0.02, pow(y, 0.8)) * smoothstep(0.0, 0.14, y);
		float d = abs(p.x) / max(w, 0.001);
		a = smoothstep(1.0, 0.2, d) * smoothstep(1.0, 0.6, y + n * 0.25);
		c = mix(color, vec3(1.0, 0.92, 0.7), smoothstep(0.75, 0.0, d) * (1.0 - y));
	} else if (shape == 2) {
		float r = length(p);
		a = smoothstep(0.06, 0.0, abs(r - 0.86)) + pow(max(0.0, 1.0 - r / 0.86), 1.3) * 0.5;
	} else if (shape == 3) {
		float d = abs(p.x);
		a = (pow(max(0.0, 1.0 - d), 3.0) * 0.45 + smoothstep(0.16, 0.0, d)) * pow(UV.y, 1.3);
	} else if (shape == 4) {
		float d = length(p);
		a = pow(max(0.0, 1.0 - d), 2.0) + smoothstep(0.35, 0.15, d);
		c = mix(color, vec3(1.0), smoothstep(0.35, 0.0, d) * 0.8);
	} else if (shape == 5) {
		float r = length(p), an = atan(p.y, p.x);
		float turn = TIME * 0.05;
		a = smoothstep(0.018, 0.0, abs(r - 0.94)) + smoothstep(0.012, 0.0, abs(r - 0.72)) + smoothstep(0.012, 0.0, abs(r - 0.3));
		float k = 14.0;
		float s = (an + turn) / TAU * k;
		float id = floor(s);
		vec2 q = vec2(fract(s) - 0.5, (r - 0.83) * 7.0);
		float d = min(seg(q, vec2(0.0, -0.45), vec2(0.0, 0.45)), seg(q, vec2(0.0, 0.4 - hash(vec2(id, 1.0)) * 0.6), vec2(hash(vec2(id, 2.0)) - 0.5, 0.0)));
		a += smoothstep(0.09, 0.03, d);
		vec2 v = vec2(abs(fract((an - turn) / TAU * 4.0) - 0.5) * 2.0, r);
		a += smoothstep(0.022, 0.0, abs(r - mix(0.3, 0.72, v.x))) * step(r, 0.73);
		a *= 0.75 + 0.25 * sin(TIME * 1.3 + r * 6.0);
	} else if (shape == 6) {
		float r = length(p), an = atan(p.y, p.x);
		float n = noise(vec2(an * 2.0 + r * 5.0 - TIME * 1.6, r * 4.0 + TIME * 0.7));
		a = smoothstep(1.0, 0.86, r) * (smoothstep(0.55, 0.95, r) * 1.2 + n * n * 0.8);
	}
	ALBEDO = c * COLOR.rgb * clamp(a * strength * COLOR.a, 0.0, 1.0);
	ALPHA = 1.0;
}
