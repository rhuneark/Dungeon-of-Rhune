/**
 * The one shader behind every lit look. Geometry is real 3D (position,
 * normal, color per vertex) in world units; the vertex stage applies pose and
 * projection, the fragment stage lights it per pixel.
 *
 * Where the depth comes from:
 *  - uView.z leans tall things away from screen center and pulls deep things
 *    toward it (perspective) while leaving z=0 untouched, so attack
 *    telegraphs still match their hitboxes exactly;
 *  - the key light casts analytic soft shadows from up to 16 round occluders
 *    onto every surface, characters and walls included;
 *  - pits are ray-traced into the floor quad.
 *
 * STYLE picks an art direction: 0 ink, 1 tabletop, 2 light.
 */
export const MAX_LIGHTS = 8;
export const MAX_OCCLUDERS = 16;
export const MAX_PITS = 4;

/** Material ids, per vertex. */
export const MAT = { body: 0, floor: 1, stone: 2, wood: 3, plain: 4, rune: 5 } as const;

export const VERTEX = /* glsl */ `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
in vec4 aColor;
in vec2 aInfo; // material, animated part

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

uniform vec4 uMisc;   // time, lights, occluders, pits
uniform vec4 uView;   // camera center (projected), perspective, arena size
uniform vec3 uPos;    // where the mesh's container stands (x, y) and height
uniform vec3 uOffset; // attachment point, in world axes
uniform vec4 uPose;   // yaw, pitch, horizontal scale, vertical scale
uniform vec4 uAnim;   // stride, moving, windup, size

out vec3 vWorld;
out vec3 vNormal;
out vec4 vColor;
out vec3 vLocal;
flat out float vMat;

void main() {
    vec3 p = aPosition;
    float size = uAnim.w;
    float part = aInfo.y;
    if (part > 0.5 && part < 2.5) { // feet, alternating
        float a = uAnim.x + part * 3.14159;
        p.x += sin(a) * size * 0.45 * uAnim.y;
        p.z += max(0.0, cos(a)) * size * 0.4 * uAnim.y;
    } else if (part > 2.5 && part < 3.5) { // jaw, hinged at the back
        p.z += max(0.0, p.x + size * 0.8) * (uAnim.z * 0.55 + 0.05 * sin(uMisc.x * 3.0));
    } else if (part > 3.5 && part < 4.5) { // arms
        p.z += uAnim.z * size * 1.1 + sin(uAnim.x) * size * 0.12 * uAnim.y;
        p.x -= uAnim.z * size * 0.25;
    } else if (part > 4.5) { // tails, antennae
        p.y += sin(uMisc.x * 7.0 + p.x * 0.12) * size * 0.2;
    }
    p *= vec3(uPose.z, uPose.z, uPose.w);
    vec3 n = normalize(aNormal / vec3(uPose.z, uPose.z, max(uPose.w, 0.05)));

    float cp = cos(uPose.y), sp = sin(uPose.y);
    p = vec3(p.x * cp + p.z * sp, p.y, -p.x * sp + p.z * cp);
    n = vec3(n.x * cp + n.z * sp, n.y, -n.x * sp + n.z * cp);
    float cy = cos(uPose.x), sy = sin(uPose.x);
    p = vec3(p.x * cy - p.y * sy, p.x * sy + p.y * cy, p.z);
    n = vec3(n.x * cy - n.y * sy, n.x * sy + n.y * cy, n.z);
    p += uOffset + vec3(0.0, 0.0, uPos.z);

    vec3 w = vec3(uPos.xy + p.xy, p.z);
    const float KX = 0.70710678;
    const float KY = 0.35355339;
    vec2 iso = vec2((p.x - p.y) * KX, (p.x + p.y) * KY - p.z);
    vec2 abs2 = vec2((w.x - w.y) * KX, (w.x + w.y) * KY);
    iso += (abs2 - uView.xy) * w.z * uView.z;

    vec3 clip = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(iso, 1.0);
    gl_Position = vec4(clip.xy, -((w.x + w.y) + w.z * 1.2 - 1500.0) / 9000.0, 1.0);
    vWorld = w;
    vNormal = n;
    vColor = aColor;
    vLocal = aPosition;
    vMat = aInfo.x;
}
`;

export function fragment(style: 0 | 1 | 2): string {
    return /* glsl */ `#version 300 es
precision highp float;
#define STYLE ${style}
in vec3 vWorld;
in vec3 vNormal;
in vec4 vColor;
in vec3 vLocal;
flat in float vMat;
out vec4 finalColor;

uniform vec4 uColor; // Pixi's per-object tint + alpha

uniform vec4 uMisc;
uniform vec4 uView;
uniform vec4 uLightPos[${MAX_LIGHTS}]; // xyz, radius
uniform vec4 uLightCol[${MAX_LIGHTS}]; // rgb, power
uniform vec4 uOcc[${MAX_OCCLUDERS}];   // xy, radius, height
uniform vec4 uPit[${MAX_PITS}];        // xy, radius, openness
uniform vec4 uEssence;                 // build color, element count
uniform vec4 uGobo;                    // fire, ice, lightning, arcane weights
uniform vec3 uHero;
uniform vec3 uFog;
uniform vec3 uAccent;
uniform sampler2D uPaint;

uniform vec4 uFx;     // flash, seed, dissolve, falling into a pit
uniform vec4 uStatus; // rgb, amount
uniform vec4 uAnim;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.13 + 7.1) * 0.3 + noise(p * 4.31 + 3.7) * 0.15; }

float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }

/** Masonry: returns (distance to joint, id.x, id.y); g is the bevel slope. */
vec3 masonry(vec2 uv, vec2 size, float stagger, out vec2 g) {
    float row = floor(uv.y / size.y);
    vec2 q = vec2(uv.x + hash(vec2(row, 3.1)) * size.x * stagger, uv.y) / size;
    vec2 id = floor(q), f = fract(q);
    vec2 e = min(f, 1.0 - f) * size;
    vec2 s = sign(f - 0.5);
    float d = min(e.x, e.y);
    g = (e.x < e.y ? vec2(s.x, 0.0) : vec2(0.0, s.y)) * (1.0 - smoothstep(0.0, 6.0, d));
    return vec3(d, id);
}

float shadowAt(vec3 P, vec3 L) {
    float lit = 1.0;
    vec2 D = L.xy - P.xy;
    float dd = max(dot(D, D), 1.0);
    int n = int(uMisc.z);
    for (int i = 0; i < ${MAX_OCCLUDERS}; i++) {
        if (i >= n) break;
        vec4 o = uOcc[i];
        vec2 c = o.xy - P.xy;
        float self = length(c);
        if (self < o.z * 1.25) continue; // standing on/in it: its own shading handles that
        float t = clamp(dot(c, D) / dd, 0.0, 1.0);
        float d = length(t * D - c);
        float ray = P.z + t * (L.z - P.z);
        float soft = 3.0 + self * 0.06;
        float hit = (1.0 - smoothstep(o.z - soft, o.z + soft, d)) * (1.0 - smoothstep(o.w - 10.0, o.w + 4.0, ray));
        lit = min(lit, 1.0 - hit);
    }
    return lit;
}

/** The hero's light has a shape in the light look: the elements of your build cut patterns into it. */
float gobo(vec2 d) {
    float r = length(d), a = atan(d.y, d.x), t = uMisc.x;
    float g = 1.0;
    float fire = 0.72 + 0.5 * fbm(vec2(a * 3.0, r * 0.02 - t * 1.8));
    float ice = 0.62 + 0.75 * smoothstep(0.05, 0.4, abs(fract(a * 0.9549 + 0.02 * sin(r * 0.05)) - 0.5));
    float bolt = 0.5 + 1.1 * smoothstep(0.42, 0.5, abs(fract(a * 0.7957 + 0.18 * noise(vec2(r * 0.035, floor(t * 9.0)))) - 0.5)) + 0.15 * step(0.8, noise(vec2(t * 14.0, 1.0)));
    float rings = 0.62 + 0.7 * smoothstep(0.55, 0.95, sin(r * 0.075 - t * 1.6)) * step(0.22, fract(a * 1.9099 + t * 0.06 * sign(sin(r * 0.0375))));
    g = mix(g, fire, uGobo.x); g = mix(g, ice, uGobo.y); g = mix(g, bolt, uGobo.z); g = mix(g, rings, uGobo.w);
    return mix(1.0, g, smoothstep(40.0, 110.0, r));
}

/** Looking down a hole at ground point p: how far the view slides across the ground per unit of depth. */
vec2 pitDrift(vec2 p) {
    vec2 sp = vec2((p.x - p.y) * 0.70710678, (p.x + p.y) * 0.35355339);
    vec2 sd = (sp - uView.xy) * uView.z + vec2(0.0, -1.0);
    vec2 u = vec2(sd.x / 0.70710678, sd.y / 0.35355339);
    return vec2(u.x + u.y, u.y - u.x) * 0.5;
}

void main() {
    vec3 P = vWorld;
    vec3 N = normalize(vNormal);
    vec3 V = vec3(0.612, 0.612, 0.5);
    vec3 alb = vColor.rgb;
    vec3 glow = alb * vColor.a;
    float gloss = 0.0;
    float t = uMisc.x;
    float occl = 1.0;
    float deep = 0.0;
    bool isFloor = vMat > 0.5 && vMat < 1.5;
    bool isStone = vMat > 1.5 && vMat < 2.5;
    bool isWood = vMat > 2.5 && vMat < 3.5;
    bool isRune = vMat > 4.5;
    bool isBody = vMat < 0.5;

    if (uFx.w > 0.5 && P.z < 0.0) { // only visible through the hole it fell in
        float open = 0.0;
        vec2 Q = P.xy + pitDrift(P.xy) * P.z;
        for (int i = 0; i < ${MAX_PITS}; i++) if (i < int(uMisc.w) && distance(Q, uPit[i].xy) < uPit[i].z) open = 1.0;
        if (open < 0.5) discard;
    }

    // ---- pits: carve the floor open and trace down to the wall
    if (isFloor) {
        for (int i = 0; i < ${MAX_PITS}; i++) {
            if (i >= int(uMisc.w)) break;
            vec4 pit = uPit[i];
            float R = pit.z * pit.w;
            vec2 c = P.xy - pit.xy;
            float wob = 1.0 + 0.09 * (noise(normalize(c + 0.001) * 3.0 + pit.xy) - 0.5) * 2.0;
            float r = length(c) / wob;
            if (R > 2.0 && r < R) {
                vec2 dir = pitDrift(P.xy);
                float A = dot(dir, dir), B = dot(c, dir), C = dot(c, c) - R * R * wob * wob;
                float k = (-B + sqrt(max(B * B - A * C, 0.0))) / max(A, 0.001);
                P = vec3(P.xy + dir * k, -k);
                N = vec3(-normalize(P.xy - pit.xy), 0.0);
                isFloor = false; isStone = true;
                deep = smoothstep(0.0, 170.0, k);
                alb *= 0.8;
            } else if (R > 2.0) {
                float rim = 1.0 - smoothstep(R, R + 16.0, r);
                N = normalize(N + vec3(-normalize(c), 0.0) * rim * 0.9);
            }
        }
    }

    // ---- surface relief
    vec3 T = vec3(1, 0, 0), B = vec3(0, 1, 0);
    vec2 uv = P.xy;
    if (abs(N.z) < 0.6) {
        if (abs(N.x) > abs(N.y)) { uv = P.yz; T = vec3(0, 1, 0); } else { uv = P.xz; }
        B = vec3(0, 0, 1);
    }
    vec3 raw = N;
    vec2 g; float wear = fbm(uv * 0.021);
    float joint = 1.0;
    vec2 cell = vec2(0.0);
    if (isFloor || isStone) {
#if STYLE == 1
        vec3 m = masonry(uv, isFloor ? vec2(125.0) : vec2(46.0, 24.0), isFloor ? 0.0 : 1.0, g);
#else
        vec3 m = masonry(uv, isFloor ? vec2(112.0, 84.0) : vec2(62.0, 34.0), 1.0, g);
#endif
        joint = smoothstep(0.0, 3.5, m.x);
        cell = m.yz;
        vec2 tilt = vec2(hash(m.yz + 1.7), hash(m.yz + 9.2)) - 0.5;
        float e = 0.9;
        float h0 = fbm(uv * 0.06);
        vec2 rough = vec2(fbm((uv + vec2(e, 0)) * 0.06) - h0, fbm((uv + vec2(0, e)) * 0.06) - h0);
        N = normalize(N + (T * g.x + B * g.y) * 0.75 + (T * tilt.x + B * tilt.y) * 0.2 - (T * rough.x + B * rough.y) * 3.2);
        alb *= (0.78 + 0.34 * hash(m.yz)) * (0.8 + 0.4 * wear) * mix(0.32, 1.0, joint);
        // Hairline cracks.
        float cr = abs(fbm(uv * 0.017 + 31.0) - 0.5);
        alb *= 0.72 + 0.28 * smoothstep(0.0, 0.014, cr);
    }

    // ---- the paint map: everything that happened on this floor
    vec3 paint = vec3(0.0);
    float wet = 0.0;
    if (isFloor) {
#if STYLE == 0
        vec2 warp = vec2(noise(P.xy * 0.03 + t * 0.12), noise(P.yx * 0.03 - t * 0.1)) - 0.5;
        vec2 pu = (P.xy + warp * 20.0) / uView.w;
#else
        vec2 pu = P.xy / uView.w;
#endif
        float px = 2.0 / 1024.0;
        paint = max(texture(uPaint, pu).rgb - 0.07, 0.0) * 1.08;
        wet = max(paint.r, max(paint.g, paint.b));
        vec3 pa = texture(uPaint, pu + vec2(px, 0)).rgb, pb = texture(uPaint, pu + vec2(0, px)).rgb;
        vec2 ridge = vec2(max(pa.r, max(pa.g, pa.b)), max(pb.r, max(pb.g, pb.b))) - max(texture(uPaint, pu).r, max(texture(uPaint, pu).g, texture(uPaint, pu).b));
        N = normalize(N - vec3(ridge, 0.0) * 1.6 * smoothstep(0.0, 0.1, wet));
    }

    // ---- style: materials
    vec3 ambient; float rimPow = 3.0; vec3 rimCol = vec3(0.0);
    float facing = clamp(dot(N, V), 0.0, 1.0);
    float edge = 1.0 - facing;
#if STYLE == 0
    ambient = vec3(0.12, 0.125, 0.21) * (0.65 + 0.35 * N.z);
    if (isBody || isRune) {
        // A dark core wrapped in brushstrokes that never stop flowing.
        vec3 hue = isRune ? mix(alb, uEssence.rgb, 0.65) : alb;
        float ang = atan(vLocal.y, vLocal.x);
        float flow = fbm(vec2(ang * 1.5 + vLocal.z * 0.035 + uFx.y * 7.0, vLocal.z * 0.075 - t * 0.55));
        float stroke = smoothstep(0.08, 0.0, abs(flow - 0.5)) + 0.7 * smoothstep(0.05, 0.0, abs(flow - 0.34));
        float bristle = 0.55 + 0.45 * noise(vec2(ang * 14.0, vLocal.z * 0.5));
        float outline = smoothstep(0.52, 0.8, edge + 0.14 * noise(vLocal.xz * 0.35 + t));
        glow += hue * (stroke * bristle * 0.75 + outline * 1.15) * (0.85 + uAnim.z * 1.6);
        alb = hue * 0.34 + 0.02;
        gloss = 0.5;
    }
    if (isStone || isFloor) {
        // Dormant script wakes up near the hero and around fresh ink.
        vec2 gc = uv / 25.0; vec2 gi = floor(gc); vec2 gf = fract(gc) - 0.5;
        float on = step(isFloor ? 0.93 : 0.66, hash(cell * 1.31 + 0.5)) * joint;
        float h1 = hash(gi + 5.0), h2 = hash(gi + 2.0), side = h1 > 0.5 ? 1.0 : -1.0;
        float d1 = seg(gf, vec2(-0.12 * side, -0.4), vec2(-0.12 * side, 0.4)); // a stave
        d1 = min(d1, seg(gf, vec2(-0.12 * side, 0.4 - h2 * 0.35), vec2(0.24 * side, 0.18 - h2 * 0.35))); // with one or two branches
        if (h2 > 0.4) d1 = min(d1, seg(gf, vec2(-0.12 * side, -0.05), vec2(0.24 * side, h1 * 0.4 - 0.35)));
        if (h1 > 0.75) d1 = min(d1, seg(gf, vec2(0.24 * side, -0.35), vec2(0.24 * side, 0.3)));
        float glyph = smoothstep(0.09, 0.035, d1) * step(0.12, hash(gi));
        float wake = exp(-pow(length(P.xy - uHero.xy) / 330.0, 2.0));
        glow += mix(uAccent, uEssence.rgb, 0.5) * glyph * on * (0.07 + wake * 0.95) * (0.75 + 0.25 * sin(t * 1.7 + cell.x)) * (1.0 - deep);
    }
    // Ink is alive: saturated, pooled brighter in the middle, with slow currents running through it.
    vec3 ink = pow(paint, vec3(1.35)) * 1.25;
    float current = 0.62 + 0.55 * smoothstep(0.35, 0.65, fbm(P.xy * 0.028 + vec2(t * 0.16, -t * 0.11)));
    alb = mix(alb, vec3(0.015), smoothstep(0.05, 0.35, wet) * 0.85);
    gloss = max(gloss, smoothstep(0.1, 0.4, wet) * 0.8);
    glow += ink * current;
    glow += deep * vec3(0.13, 0.07, 0.34) * (0.5 + noise(uv * 0.03 + vec2(0, t * 0.4)));
#elif STYLE == 1
    ambient = vec3(0.25, 0.20, 0.23) * (0.7 + 0.3 * N.z);
    if (isWood || (isStone && deep > 0.0)) {
        float plank = floor(uv.y / 130.0);
        float ring = fbm(vec2(uv.x * 0.006 + plank * 9.0, uv.y * 0.09)) + 0.25 * fbm(vec2(uv.x * 0.03, uv.y * 0.6));
        alb = mix(vec3(0.23, 0.115, 0.055), vec3(0.47, 0.26, 0.125), smoothstep(0.35, 0.95, ring));
        alb *= smoothstep(0.0, 0.03, abs(fract(uv.y / 130.0) - 0.5) * -1.0 + 0.5) * 0.6 + 0.4;
        gloss = 0.35;
    }
    if (isFloor || (isStone && deep <= 0.0)) {
        // Hand-painted: dry-brushed raised edges over a dark wash in the recesses.
        float worn = smoothstep(9.0, 3.0, length(g) > 0.0 ? 3.0 : 9.0) * joint;
        alb = mix(alb, alb * 1.55 + 0.05, worn * 0.7 * (0.4 + 0.6 * noise(uv * 0.25)));
        gloss = 0.12;
    }
    if (isBody || isRune) {
        float top = smoothstep(0.2, 0.9, N.z);
        float recess = 0.72 + 0.28 * smoothstep(0.0, 26.0, vLocal.z);
        alb *= recess * (0.9 + 0.2 * noise(vLocal.xz * 0.7 + vLocal.y));
        alb = mix(alb, min(alb * 1.45 + 0.07, 1.0), top * 0.6); // dry-brush highlight
        gloss = 0.3;
        if (isRune) glow += uEssence.rgb * 0.25;
    }
    // Spilled paint, still glossy.
    alb = mix(alb, paint / max(wet, 0.001) * 0.85, smoothstep(0.1, 0.4, wet));
    gloss = max(gloss, smoothstep(0.15, 0.5, wet) * 0.9);
#else
    ambient = vec3(0.030, 0.034, 0.055) * (0.6 + 0.4 * N.z);
    if (isBody) {
        // Obsidian: nearly invisible until light finds an edge.
        glow += alb * pow(edge, 2.0) * (0.62 + uAnim.z * 1.5);
        alb = alb * 0.42 + 0.05;
        gloss = 1.0;
    } else if (isRune) {
        glow += uEssence.rgb * (0.85 + 0.2 * sin(t * 5.0));
    } else {
        gloss = 0.28;
    }
    glow += paint * (0.5 + 0.5 * step(0.45, noise(P.xy * 0.16)) * (0.6 + 0.4 * sin(t * 2.0 + P.x * 0.05)));
#endif

    // ---- lights
    vec3 col = alb * ambient;
    int n = int(uMisc.y);
    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
        if (i >= n) break;
        vec3 L = uLightPos[i].xyz - P;
        float d = length(L);
        float fall = clamp(1.0 - pow(d / uLightPos[i].w, 2.0), 0.0, 1.0);
        if (fall <= 0.0) continue;
        fall *= fall;
        L /= d;
        float ndl = dot(N, L);
        float diff = max(ndl, 0.0) * 0.85 + max(ndl * 0.5 + 0.5, 0.0) * 0.15 * step(-0.35, dot(raw, L));
        float vis = 1.0;
        if (i == 0) {
            vis = shadowAt(P, uLightPos[0].xyz);
#if STYLE == 2
            vis *= gobo(P.xy - uLightPos[0].xy);
#endif
        }
        vec3 c = uLightCol[i].rgb * uLightCol[i].a * fall * vis;
        col += alb * c * diff;
        float spec = pow(max(dot(N, normalize(L + V)), 0.0), 38.0) * gloss;
        col += c * spec * 0.8;
    }

    // Contact darkening where vertical things meet the ground.
    if (!isFloor && P.z >= 0.0) col *= 0.62 + 0.38 * smoothstep(0.0, 22.0, P.z);
    glow += rimCol;
    col = mix(col, col * uStatus.rgb * 1.6 + uStatus.rgb * 0.14, uStatus.a);
    col += glow;

    // Depth haze: the drop below, and distance behind the back walls.
#if STYLE == 1
    float haze = deep * 0.85;
#else
    float haze = 1.0 - exp(min(P.z, 0.0) / 190.0);
    haze = max(haze, smoothstep(60.0, 900.0, max(-P.x, -P.y)));
#endif
    col = mix(col, uFog, haze);
    col = mix(col, vec3(1.0), uFx.x);
    col = col / (1.0 + max(col - 0.75, 0.0) * 0.55); // soft shoulder, keeps hot colors saturated

    float a = uColor.a;
    if (uFx.z > 0.0) { // burn away from the edges of noise
        float n2 = noise(vLocal.xy * 0.22 + vLocal.z * 0.17);
        if (n2 < uFx.z) discard;
        col += (1.0 - smoothstep(0.0, 0.16, n2 - uFx.z)) * vColor.rgb * 2.0;
    }
    finalColor = vec4(col * a, a);
}
`;
}
