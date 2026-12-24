shader_type spatial;
// The dark line round a figure: its back faces, pushed out along the smoothed
// normal that Cast stores in TANGENT.
render_mode unshaded, cull_front, shadows_disabled;
uniform vec3 color : source_color = vec3(0.02, 0.01, 0.03);
uniform float width = 0.03;
void vertex() { VERTEX += TANGENT * width; }
void fragment() { ALBEDO = color; }
