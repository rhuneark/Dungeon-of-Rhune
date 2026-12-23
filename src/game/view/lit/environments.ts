/**
 * Everything around the play surface. This is most of what stops the floor
 * reading as a flat card: walls standing behind it, a drop in front of it,
 * and things at other heights in the distance.
 */
import type { Geometry } from 'pixi.js';
import { Builder, shade, type V3 } from './builder.ts';
import { MAT } from './shader.ts';

/** Repeatable layout noise, so a floor looks the same every time it's rebuilt. */
function seeded(seed: number): () => number {
    let s = seed;
    return () => {
        s = (s * 16807) % 2147483647;
        return s / 2147483647;
    };
}

export function squareFloor(size: number, color: number): Geometry {
    const b = new Builder(false, MAT.floor);
    b.quad([0, 0, 0], [size, 0, 0], [size, size, 0], [0, size, 0], { color });
    return b.build();
}

export function roundFloor(radius: number, cx: number, cy: number, color: number): Geometry {
    const b = new Builder(false, MAT.floor);
    const n = 64;
    for (let i = 0; i < n; i++) {
        const p = (j: number): V3 => [cx + Math.cos((j / n) * Math.PI * 2) * radius, cy + Math.sin((j / n) * Math.PI * 2) * radius, 0];
        b.tri([cx, cy, 0], p(i), p(i + 1), { color });
    }
    return b.build();
}

/** A ruin hanging over an abyss: broken back walls with alcoves, crumbling front lip, spires rising from below. */
export function ruins(size: number, stone: number, lamp: number, round?: { radius: number; cx: number; cy: number }): Geometry {
    const rnd = seeded(round ? 77 : 4242);
    const b = new Builder(false, MAT.stone);
    const s = { color: stone };
    const deep = { color: shade(stone, 0.85) };

    if (round) {
        const { radius, cx, cy } = round;
        b.lathe(cx, cy, [[radius * 0.55, -520], [radius * 0.8, -260], [radius * 0.94, -70], [radius + 6, -26], [radius + 6, 0]], deep, 64);
        // Low broken ring wall, taller at the back.
        for (let i = 0; i < 46; i++) {
            const a = (i / 46) * Math.PI * 2;
            const back = -(Math.cos(a) + Math.sin(a)) * 0.707;
            if (rnd() < 0.2 && back < 0.4) continue;
            const h = back > 0.25 ? 70 + rnd() * 90 * back : 10 + rnd() * 18;
            b.box(cx + Math.cos(a) * (radius + 14), cy + Math.sin(a) * (radius + 14), -30, 36, 100, h + 30, s, 0.96, a);
        }
    } else {
        // Cliff below the two near edges.
        for (let i = 0; i < 15; i++) {
            const w = size / 15;
            const x = (i + 0.5) * w;
            for (const flip of [0, 1]) {
                const j = rnd() * 16;
                const [cx, cy] = flip ? [x, size + 12 - j] : [size + 12 - j, x];
                b.box(cx, cy, -560, flip ? w + 2 : 50, flip ? 50 : w + 2, 558 - rnd() * 7, deep, 1);
                // Crumbling lip: low enough never to hide anyone.
                if (rnd() < 0.62) b.box(cx + (flip ? 0 : 8), cy + (flip ? 8 : 0), -4, flip ? w * (0.4 + rnd() * 0.5) : 26, flip ? 26 : w * (0.4 + rnd() * 0.5), 12 + rnd() * 16, s, 0.92);
            }
        }
        // Back walls: buttressed bays, some collapsed, some with a lit alcove.
        const bays = 10;
        const w = size / bays;
        for (let i = 0; i < bays; i++) {
            for (const flip of [0, 1]) {
                const c = (i + 0.5) * w;
                const at = (along: number, back: number): [number, number] => (flip ? [along, -back] : [-back, along]);
                const dims = (along: number, thick: number): [number, number] => (flip ? [along, thick] : [thick, along]);
                const broken = rnd() < 0.28;
                const h = broken ? 45 + rnd() * 60 : 190 + rnd() * 70;
                b.box(...at(c, 34), -30, ...dims(w, 44), h + 30, s);
                if (broken) {
                    for (let k = 0; k < 5; k++) b.box(...at(c + (rnd() - 0.5) * w * 0.8, 4 + rnd() * 20), 0, 14 + rnd() * 24, 14 + rnd() * 20, 8 + rnd() * 18, s, 0.8, rnd() * 3);
                } else {
                    // Coping, recessed arch with a lamp in it.
                    b.box(...at(c, 34), h, ...dims(w * 0.98, 58), 16, s);
                    if (i % 2 === flip) {
                        b.box(...at(c, 9), 42, ...dims(52, 8), 88, { color: shade(stone, 0.35) }, 0.9);
                        b.box(...at(c, 2), 32, ...dims(66, 24), 11, s);
                        b.lathe(...at(c, -1), [[3, 43], [8, 52], [6, 62], [0, 80]], { color: lamp, glow: 1.5, mat: MAT.plain }, 8);
                    }
                }
                b.box(...at(i * w, 16), -30, ...dims(30, 52), 250 + rnd() * 40, s, 0.82);
            }
        }
        // Towers beyond the wall.
        for (let i = 0; i < 11; i++) {
            const back = 170 + rnd() * 430;
            const along = rnd() * size * 1.1;
            const [x, y] = i % 2 ? [along, -back] : [-back, along];
            const r = 34 + rnd() * 46;
            const h = 280 + rnd() * 300;
            b.lathe(x, y, [[r * 1.15, -300], [r, h], [r * 1.35, h + 18], [r * 1.35, h + 46], [0, h + 40 + r * 1.4]], s, 8);
        }
    }
    // Drowned spires and a broken bridge under the near edges.
    const c0 = round ? round.cx : size / 2;
    for (let i = 0; i < 20; i++) {
        const a = -0.55 + (i / 19) * (Math.PI / 2 + 1.1);
        const d = (round ? round.radius : size * 0.62) + 210 + rnd() * 420;
        const x = c0 + Math.cos(a) * d * 1.12;
        const y = c0 + Math.sin(a) * d * 1.12;
        const r = 26 + rnd() * 52;
        const top = -110 - rnd() * 230;
        b.lathe(x, y, [[r * 1.3, -820], [r, top], [r * 1.2, top + 12], [r * 1.2, top + 26], [0, top + 26]], deep, 9);
        if (rnd() < 0.35) b.lathe(x, y, [[4, top + 26], [10, top + 38], [7, top + 50], [0, top + 72]], { color: lamp, glow: 1.4, mat: MAT.plain }, 8);
    }
    return b.build();
}

/** Position of the candle flame, in arena units. */
export const CANDLE: V3 = [-150, 230, 455];

/** A gaming table seen from the board: everything here is domestic-sized, which makes the board feel tiny. */
export function table(size: number, round?: { radius: number; cx: number; cy: number }): Geometry {
    const rnd = seeded(99);
    const b = new Builder(false, MAT.plain);
    const T = -52; // tabletop, one board-thickness down
    b.quad([-1900, -1900, T], [3600, -1900, T], [3600, 3600, T], [-1900, 3600, T], { color: 0x6b3f1f, mat: MAT.wood });

    if (round) {
        b.lathe(round.cx, round.cy, [[round.radius + 26, T], [round.radius + 26, -12], [round.radius + 8, 0], [round.radius, 0]], { color: 0x8a5a33, mat: MAT.wood }, 64);
    } else {
        // Board frame with rounded brass corners.
        for (const [x, y, w, d] of [[size / 2, -20, size + 80, 40], [size / 2, size + 20, size + 80, 40], [-20, size / 2, 40, size], [size + 20, size / 2, 40, size]]) b.box(x, y, T, w, d, -T + 7, { color: 0x8a5a33, mat: MAT.wood }, 0.995);
        for (const [x, y] of [[-20, -20], [size + 20, -20], [-20, size + 20], [size + 20, size + 20]]) b.lathe(x, y, [[40, T], [40, 6], [30, 13], [0, 15]], { color: 0xd4a13a }, 16);
        // Stand-up castle flats along the back: painted card on wooden feet.
        for (let i = 0; i < 9; i++) {
            for (const flip of [0, 1]) {
                const c = (i + 0.5) * (size / 9);
                if (!flip && i === 1) continue; // gap for the candle's light
                const h = 120 + rnd() * 70;
                const [x, y] = flip ? [c, -8] : [-8, c];
                const lean = (rnd() - 0.5) * 0.06;
                b.box(x, y, 0, flip ? 150 : 13, flip ? 13 : 150, h, { color: 0x9a9184, mat: MAT.stone }, 1, lean);
                for (let k = 0; k < 4; k++) {
                    const o = -56 + k * 37;
                    b.box(x + (flip ? o : 0), y + (flip ? 0 : o), h, flip ? 21 : 13, flip ? 13 : 21, 20, { color: 0x9a9184, mat: MAT.stone }, 1, lean);
                }
                b.box(x + (flip ? 0 : 12), y + (flip ? 12 : 0), 0, 30, 30, 12, { color: 0x7c5a3a, mat: MAT.wood });
            }
        }
    }

    // The candle: huge, dripping, just off the board.
    const [cx, cy, cz] = CANDLE;
    const wax = { color: 0xf2e4c0, glow: 0.06 };
    b.lathe(cx, cy, [[128, T], [134, T + 14], [120, T + 26], [84, T + 24], [82, T + 60]], { color: 0xc99a35 }, 28);
    b.lathe(cx, cy, [[80, T + 30], [74, cz - 190], [68, cz - 82], [72, cz - 66], [58, cz - 62], [0, cz - 70]], (k) => ({ color: 0xf2e4c0, glow: k > 1 ? 0.45 : 0.06 }), 24);
    for (let i = 0; i < 13; i++) {
        const a = rnd() * 6.28;
        const len = 60 + rnd() * 210;
        b.limb([cx + Math.cos(a) * 68, cy + Math.sin(a) * 68, cz - 66], [cx + Math.cos(a) * 78, cy + Math.sin(a) * 78, cz - 66 - len], 9, 13, wax, 7);
    }
    b.limb([cx, cy, cz - 72], [cx + 2, cy, cz - 36], 4, 3, { color: 0x1c1410 }, 6);
    b.lathe(cx, cy, [[4, cz - 48], [19, cz - 20], [13, cz + 16], [0, cz + 62]], (k) => ({ color: k ? 0xffb545 : 0xff8a2a, glow: 2.2 }), 14);

    const far = round ? round.radius + round.cx : size;
    const die = (x: number, y: number, r: number, color: number) => {
        // Two stacked faceted cones read as a d20 at this size.
        for (let i = 0; i < 5; i++) {
            const p = (j: number, k: number, z: number): V3 => [x + Math.cos((j / 5) * 6.283) * r * k, y + Math.sin((j / 5) * 6.283) * r * k, T + z];
            const top: V3 = [x, y, T + r * 1.75];
            const col = (n: number) => ({ color: shade(color, n) });
            b.tri(p(i, 0.95, r * 1.3), p(i + 1, 0.95, r * 1.3), top, col(1.25));
            b.tri(p(i + 0.5, 1, r * 0.55), p(i + 1, 0.95, r * 1.3), p(i, 0.95, r * 1.3), col(1));
            b.tri(p(i + 0.5, 1, r * 0.55), p(i + 1.5, 1, r * 0.55), p(i + 1, 0.95, r * 1.3), col(0.85));
            b.tri(p(i + 0.5, 0.5, 0), p(i + 1.5, 0.5, 0), p(i + 1.5, 1, r * 0.55), col(0.6));
            b.tri(p(i + 0.5, 0.5, 0), p(i + 1.5, 1, r * 0.55), p(i + 0.5, 1, r * 0.55), col(0.6));
        }
    };
    die(far + 175, far * 0.42, 74, 0xb91c1c);
    die(far + 300, far * 0.56, 60, 0x1d4ed8);
    die(far * 0.36, far + 190, 68, 0x15803d);
    // Coins.
    for (let i = 0; i < 15; i++) {
        const x = far * 0.62 + rnd() * 300;
        const y = far + 130 + rnd() * 240;
        const stack = 1 + Math.floor(rnd() * 5);
        for (let k = 0; k < stack; k++) b.lathe(x + rnd() * 6, y + rnd() * 6, [[34, T + k * 9], [36, T + k * 9 + 2], [36, T + k * 9 + 7], [33, T + k * 9 + 9], [0, T + k * 9 + 8]], { color: 0xd9a63a }, 18);
    }
    // Rulebooks and a mug behind the board.
    b.box(far * 0.62, -330, T, 520, 360, 62, { color: 0x7f1d1d }, 1, 0.12);
    b.box(far * 0.62, -330, T + 8, 526, 340, 46, { color: 0xe8dcc0 }, 1, 0.12);
    b.box(far * 0.64, -345, T + 62, 440, 320, 54, { color: 0x1e3a5f }, 1, -0.16);
    b.lathe(-330, far * 0.72, [[120, T], [128, T + 20], [124, T + 250], [132, T + 262], [112, T + 262], [108, T + 210], [0, T + 206]], (k) => ({ color: k > 4 ? 0x3b1d0c : 0x8aa0a8 }), 28);
    // Pencil lying in front.
    b.limb([far + 130, far * 0.72, T + 14], [far + 470, far * 0.98, T + 14], 14, 14, { color: 0xeab308 }, 6);
    b.limb([far + 130, far * 0.72, T + 14], [far + 88, far * 0.69, T + 14], 14, 1, { color: 0xf0d9b0 }, 6);
    return b.build();
}
