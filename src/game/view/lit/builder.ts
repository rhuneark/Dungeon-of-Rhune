/**
 * Procedural modeling kit: accumulates triangles with normals, color and
 * material. Units are world units; +x is forward, +z is up. `flat` builds
 * faceted (carved) surfaces instead of smooth ones.
 */
import { Geometry } from 'pixi.js';
import { MAT } from './shader.ts';

export type V3 = [number, number, number];

export interface Paint {
    color: number;
    /** Self-illumination, 0 = none. */
    glow?: number;
    mat?: number;
    /** Animated part, see the vertex shader: 1/2 feet, 3 jaw, 4 arms, 5 tail. */
    part?: number;
}

export class Builder {
    private pos: number[] = [];
    private nor: number[] = [];
    private col: number[] = [];
    private info: number[] = [];

    constructor(private flat = false, private defaultMat: number = MAT.body) {}

    private vert(p: V3, n: V3, s: Paint) {
        this.pos.push(...p);
        this.nor.push(...n);
        const c = s.color;
        this.col.push(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, s.glow ?? 0);
        this.info.push(s.mat ?? this.defaultMat, s.part ?? 0);
    }

    tri(a: V3, b: V3, c: V3, s: Paint, normals?: [V3, V3, V3]) {
        const face = normalize(cross(sub(b, a), sub(c, a)));
        const n = this.flat || !normals ? [face, face, face] : normals;
        this.vert(a, n[0], s);
        this.vert(b, n[1], s);
        this.vert(c, n[2], s);
    }

    /** Corners counter-clockwise seen from outside. */
    quad(a: V3, b: V3, c: V3, d: V3, s: Paint) {
        this.tri(a, b, c, s);
        this.tri(a, c, d, s);
    }

    /** Tapered box resting on z0. */
    box(x: number, y: number, z0: number, w: number, d: number, h: number, s: Paint, taper = 1, yaw = 0) {
        const c = Math.cos(yaw);
        const n = Math.sin(yaw);
        const at = (sx: number, sy: number, k: number, z: number): V3 => {
            const lx = (sx * w * k) / 2;
            const ly = (sy * d * k) / 2;
            return [x + lx * c - ly * n, y + lx * n + ly * c, z];
        };
        const b = [at(-1, -1, 1, z0), at(1, -1, 1, z0), at(1, 1, 1, z0), at(-1, 1, 1, z0)];
        const t = [at(-1, -1, taper, z0 + h), at(1, -1, taper, z0 + h), at(1, 1, taper, z0 + h), at(-1, 1, taper, z0 + h)];
        for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            this.quad(b[i], b[j], t[j], t[i], s);
        }
        this.quad(t[0], t[1], t[2], t[3], s);
    }

    /** Surface between two arbitrary rings: limbs, horns, spikes, handles. */
    limb(a: V3, b: V3, ra: number, rb: number, s: Paint, seg = 8) {
        const axis = normalize(sub(b, a));
        const side = normalize(cross(axis, Math.abs(axis[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
        const up = cross(side, axis);
        const ring = (c: V3, r: number, i: number): [V3, V3] => {
            const t = (i / seg) * Math.PI * 2;
            const n: V3 = [0, 1, 2].map((k) => side[k] * Math.cos(t) + up[k] * Math.sin(t)) as V3;
            return [[c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r], n];
        };
        for (let i = 0; i < seg; i++) {
            const [a0, n0] = ring(a, ra, i);
            const [a1, n1] = ring(a, ra, i + 1);
            const [b0] = ring(b, rb, i);
            const [b1] = ring(b, rb, i + 1);
            this.tri(a0, b0, b1, s, [n0, n0, n1]);
            this.tri(a0, b1, a1, s, [n0, n1, n1]);
            this.tri(b0, b, b1, s, [axis, axis, axis]);
        }
    }

    /** Spin a (radius, height) profile around a vertical axis. */
    lathe(x: number, y: number, profile: [number, number][], s: Paint | ((k: number) => Paint), seg = 20) {
        for (let k = 0; k < profile.length - 1; k++) {
            const [r0, z0] = profile[k];
            const [r1, z1] = profile[k + 1];
            const paint = typeof s === 'function' ? s(k) : s;
            const slope = Math.atan2(r0 - r1, z1 - z0);
            for (let i = 0; i < seg; i++) {
                const p = (j: number, r: number, z: number): V3 => [x + Math.cos((j / seg) * Math.PI * 2) * r, y + Math.sin((j / seg) * Math.PI * 2) * r, z];
                const n = (j: number): V3 => {
                    const t = (j / seg) * Math.PI * 2;
                    return [Math.cos(t) * Math.cos(slope), Math.sin(t) * Math.cos(slope), Math.sin(slope)];
                };
                if (r0 > 0.01) this.tri(p(i, r0, z0), p(i + 1, r0, z0), p(i + 1, r1, z1), paint, [n(i), n(i + 1), n(i + 1)]);
                if (r1 > 0.01) this.tri(p(i, r0, z0), p(i + 1, r1, z1), p(i, r1, z1), paint, [n(i), n(i + 1), n(i)]);
            }
        }
    }

    ellipsoid(c: V3, r: V3, s: Paint, seg = 14, rings = 8) {
        const p = (i: number, j: number): [V3, V3] => {
            const th = (i / seg) * Math.PI * 2;
            const ph = (j / rings) * Math.PI - Math.PI / 2;
            const u: V3 = [Math.cos(th) * Math.cos(ph), Math.sin(th) * Math.cos(ph), Math.sin(ph)];
            return [[c[0] + u[0] * r[0], c[1] + u[1] * r[1], c[2] + u[2] * r[2]], normalize([u[0] / r[0], u[1] / r[1], u[2] / r[2]])];
        };
        for (let j = 0; j < rings; j++) {
            for (let i = 0; i < seg; i++) {
                const [a, na] = p(i, j);
                const [b, nb] = p(i + 1, j);
                const [d, nd] = p(i + 1, j + 1);
                const [e, ne] = p(i, j + 1);
                if (j > 0) this.tri(a, b, d, s, [na, nb, nd]);
                if (j < rings - 1) this.tri(a, d, e, s, [na, nd, ne]);
            }
        }
    }

    build(): Geometry {
        const count = this.pos.length / 3;
        const index = new Uint32Array(count);
        for (let i = 0; i < count; i++) index[i] = i;
        return new Geometry({
            attributes: {
                aPosition: { buffer: new Float32Array(this.pos), format: 'float32x3' },
                aNormal: { buffer: new Float32Array(this.nor), format: 'float32x3' },
                aColor: { buffer: new Float32Array(this.col), format: 'float32x4' },
                aInfo: { buffer: new Float32Array(this.info), format: 'float32x2' },
            },
            indexBuffer: index,
        });
    }
}

function sub(a: V3, b: V3): V3 {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a: V3, b: V3): V3 {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function normalize(a: V3): V3 {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
}

export function shade(color: number, f: number): number {
    const ch = (s: number) => Math.min(255, Math.max(0, Math.round(((color >> s) & 0xff) * f)));
    return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export function rgb(color: number): V3 {
    return [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255];
}
