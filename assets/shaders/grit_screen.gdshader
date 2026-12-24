shader_type canvas_item;
// 32-Bit: the low-resolution picture, put through ordered dithering onto a
// hand-picked set of colours (assets/art/surface/grit_lut.png, a 32^3 cube).
uniform sampler2D screen : hint_screen_texture, filter_nearest;
uniform sampler2D lut : filter_nearest;
uniform float px = 3.0;
uniform float strength = 0.6;
uniform float dither = 0.035;

float bayer(vec2 p) {
	ivec2 i = ivec2(mod(p, 4.0));
	const float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
	return m[i.y * 4 + i.x] / 16.0 - 0.47;
}
void fragment() {
	vec2 size = 1.0 / SCREEN_PIXEL_SIZE;
	vec2 cell = floor(SCREEN_UV * size / px);
	vec3 c = texture(screen, (cell + 0.5) * px / size).rgb;
	vec2 d = (SCREEN_UV - 0.5) * vec2(1.0, 1.1);
	c *= 1.0 - smoothstep(0.3, 0.8, length(d)) * strength;
	c = clamp(c + bayer(cell) * dither * (0.5 + c * 1.2), 0.0, 1.0);
	vec3 i = floor(c * 31.0 + 0.5);
	COLOR = vec4(texture(lut, vec2((i.b * 32.0 + i.r + 0.5) / 1024.0, (i.g + 0.5) / 32.0)).rgb, 1.0);
}
