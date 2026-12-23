/**
 * Placeholder models, built in code. Shared by every lit look so the
 * directions differ by material, light and motion rather than by who got the
 * nicer model. Silhouette says what it does: horns and club = melee, low
 * quadruped = charges, tall bell = lobs, all jaw = heavy.
 */
import type { Geometry } from 'pixi.js';
import type { EnemyDef } from '../../data/types.ts';
import type { StationKind } from '../look.ts';
import { Builder, shade, type V3 } from './builder.ts';
import { MAT } from './shader.ts';

export interface SculptStyle {
    /** Faceted, carved surfaces. */
    flat: boolean;
    /** Stands on a round game-piece base. */
    base: boolean;
    eye: number;
    eyeGlow: number;
    /** Self-light on the hero's cloth, for looks dark enough to lose them in. */
    heroGlow: number;
}

export interface Sculpt {
    geometry: Geometry;
    height: number;
}

const BASE_H = 6;

function start(s: SculptStyle, r: number): { b: Builder; z: number } {
    const b = new Builder(s.flat);
    if (!s.base) return { b, z: 0 };
    b.lathe(0, 0, [[r * 1.25, 0], [r * 1.25, BASE_H * 0.7], [r * 1.12, BASE_H], [0, BASE_H]], { color: 0x2a1d17, mat: MAT.plain }, 22);
    return { b, z: BASE_H };
}

function eyes(b: Builder, s: SculptStyle, x: number, spread: number, z: number, r: number, part = 0) {
    for (const side of [-1, 1]) b.ellipsoid([x, side * spread, z], [r * 0.7, r, r], { color: s.eye, glow: s.eyeGlow, mat: MAT.plain, part }, 8, 6);
}

function feet(b: Builder, r: number, z: number, color: number) {
    b.ellipsoid([r * 0.12, -r * 0.42, z + r * 0.16], [r * 0.42, r * 0.26, r * 0.2], { color, part: 1 }, 9, 6);
    b.ellipsoid([r * 0.12, r * 0.42, z + r * 0.16], [r * 0.42, r * 0.26, r * 0.2], { color, part: 2 }, 9, 6);
}

export function sculptHero(s: SculptStyle): Sculpt {
    const { b, z } = start(s, 17);
    feet(b, 17, z, 0x57534e);
    // One tapering robe, a short mantle over it, and a deep pointed hood.
    b.lathe(0, 0, [[17, z + 4], [15, z + 10], [11.5, z + 22], [9.5, z + 33], [0, z + 38]], { color: 0x4b5563, glow: s.heroGlow }, 12);
    b.lathe(0, 0, [[13.4, z + 18], [13.2, z + 21.5], [12, z + 22]], { color: 0xd18b2c }, 12);
    b.box(12.5, 0, z + 16.5, 3, 6.5, 6.5, { color: 0xfbbf24 });
    b.lathe(-0.5, 0, [[16.5, z + 26], [13, z + 33], [7, z + 40], [0, z + 41]], { color: 0xe7e5e4, glow: s.heroGlow }, 12);
    b.ellipsoid([1, 0, z + 44], [10.5, 10, 10], { color: 0xf5f5f4, glow: s.heroGlow }, 12, 8);
    b.limb([-3, 0, z + 48], [-19, 0, z + 55], 8.5, 0.6, { color: 0xe7e5e4, glow: s.heroGlow }, 8);
    b.ellipsoid([6.5, 0, z + 43], [6, 7.2, 7.4], { color: 0x15110f, mat: MAT.plain }, 12, 8);
    eyes(b, { ...s, eye: 0xfff2c0, eyeGlow: 1.4 }, 12.2, 3.1, z + 43.5, 2.1);
    for (const side of [-1, 1]) b.limb([1, side * 13, z + 30], [11, side * 13, z + 21], 4.4, 3.6, { color: 0xd6d3d1 }, 7);
    // Scarf trailing behind.
    b.limb([-9, 3, z + 36], [-25, 6, z + 29], 3.4, 1.2, { color: 0xdc2626, part: 5 }, 6);
    return { geometry: b.build(), height: 60 };
}

/** Along +x from the grip; the head carries the build's color. */
export function sculptHammer(s: SculptStyle): Geometry {
    const b = new Builder(s.flat);
    b.limb([-8, 0, 0], [52, 0, 0], 2.3, 2.6, { color: 0x6b4a2f });
    for (const x of [2, 9, 16]) b.limb([x, 0, 0], [x + 3, 0, 0], 3.3, 3.3, { color: 0x292524 });
    const steel = { color: 0x8f98a8 };
    b.box(60, 0, -12, 24, 36, 24, steel, 1);
    for (const side of [-1, 1]) {
        b.limb([60, side * 17, 0], [60, side * 25, 0], 14, 17, steel, 8);
        b.limb([60, side * 25, 0], [60, side * 29, 0], 17, 14, { color: 0xc0c7d4 }, 8);
        b.box(60, side * 21, -14.6, 9, 4, 29.2, { color: 0xfbbf24, mat: MAT.rune }, 1);
    }
    b.box(60, 0, -13.5, 14, 14, 27, { color: 0xfbbf24, mat: MAT.rune }, 1, Math.PI / 4);
    b.limb([72, 0, 0], [84, 0, 0], 6, 0.5, { color: 0xc0c7d4 }, 6);
    return b.build();
}

function horns(b: Builder, r: number, z: number, len: number, color: number, part = 0) {
    for (const side of [-1, 1]) {
        const mid: V3 = [-r * 0.1, side * (r * 0.5 + len * 0.35), z + len * 0.5];
        b.limb([0, side * r * 0.42, z], mid, r * 0.17, r * 0.12, { color, part }, 7);
        b.limb(mid, [r * 0.25, side * (r * 0.5 + len * 0.3), z + len], r * 0.12, 0.4, { color, part }, 7);
    }
}

function teeth(b: Builder, x: number, half: number, z: number, h: number, n: number, part = 0) {
    for (let i = 0; i < n; i++) {
        const y = n === 1 ? 0 : -half + (i / (n - 1)) * half * 2;
        b.limb([x, y, z], [x + Math.abs(h) * 0.12, y, z + h], Math.abs(h) * 0.24, 0.3, { color: 0xf3ead2, mat: MAT.plain, part }, 5);
    }
}

export function sculptEnemy(def: EnemyDef, isBoss: boolean, s: SculptStyle): Sculpt {
    const r = def.radius;
    const c = def.color;
    const dark = shade(c, 0.62);
    const pale = shade(c, 1.3);
    const { b, z } = start(s, r);

    if (def.id === 'boss_colossus') {
        // Walking masonry: slab torso, floating fists, one eye.
        feet(b, r * 1.1, z, dark);
        b.box(0, 0, z + r * 0.45, r * 1.15, r * 1.7, r * 1.35, { color: c }, 1.25);
        b.box(r * 0.1, 0, z + r * 1.85, r * 0.8, r * 0.8, r * 0.7, { color: pale }, 0.8);
        b.ellipsoid([r * 0.5, 0, z + r * 2.2], [r * 0.14, r * 0.26, r * 0.13], { color: s.eye, glow: Math.max(1, s.eyeGlow), mat: MAT.plain });
        for (const side of [-1, 1]) {
            b.box(-r * 0.05, side * r * 1.15, z + r * 1.35, r * 0.75, r * 0.6, r * 0.6, { color: dark }, 0.7);
            b.limb([0, side * r * 1.3, z + r * 1.4], [r * 0.35, side * r * 1.45, z + r * 0.85], r * 0.2, r * 0.26, { color: dark, part: 4 });
            b.box(r * 0.4, side * r * 1.45, z + r * 0.25, r * 0.7, r * 0.62, r * 0.66, { color: pale, part: 4 }, 0.9);
        }
        for (let i = 0; i < 4; i++) b.limb([-r * 0.45, (i - 1.5) * r * 0.36, z + r * 1.7], [-r * 0.8, (i - 1.5) * r * 0.5, z + r * (2.5 - Math.abs(i - 1.5) * 0.3)], r * 0.13, 1, { color: 0xfbbf24 }, 6);
        return { geometry: b.build(), height: r * 2.7 };
    }
    if (def.id === 'boss_swarmqueen') {
        // Bloated abdomen behind, raised thorax, six legs, crown.
        b.ellipsoid([-r * 0.75, 0, z + r * 0.95], [r * 1.0, r * 0.82, r * 0.78], { color: c }, 18, 11);
        for (let i = 0; i < 7; i++) b.ellipsoid([-r * (0.45 + (i % 3) * 0.32), (i % 2 ? 1 : -1) * r * 0.42, z + r * (1.42 - (i % 3) * 0.1)], [r * 0.17, r * 0.17, r * 0.14], { color: 0xfde047, glow: 0.7 }, 8, 6);
        b.limb([-r * 0.1, 0, z + r * 0.8], [r * 0.45, 0, z + r * 1.6], r * 0.42, r * 0.3, { color: dark }, 12);
        b.ellipsoid([r * 0.6, 0, z + r * 1.85], [r * 0.42, r * 0.36, r * 0.36], { color: pale });
        eyes(b, s, r * 0.93, r * 0.17, z + r * 1.92, r * 0.09);
        horns(b, r * 0.6, z + r * 2.1, r * 0.7, 0xfbbf24);
        b.limb([r * 0.45, 0, z + r * 2.15], [r * 0.3, 0, z + r * 2.85], r * 0.12, 0.5, { color: 0xfbbf24 }, 6);
        for (let i = 0; i < 6; i++) {
            const side = i % 2 ? 1 : -1;
            const k = Math.floor(i / 2) - 1;
            const knee: V3 = [k * r * 0.65, side * r * 1.15, z + r * 1.15];
            b.limb([k * r * 0.3, side * r * 0.3, z + r * 0.8], knee, r * 0.11, r * 0.08, { color: dark, part: i % 3 === 0 ? 1 : 2 }, 6);
            b.limb(knee, [k * r * 1.0, side * r * 1.5, z], r * 0.08, 1, { color: dark, part: i % 3 === 0 ? 1 : 2 }, 6);
        }
        return { geometry: b.build(), height: r * 2.6 };
    }

    if (isBoss || def.shape === 'slab') {
        // All jaw. The upper half hinges open as it winds up.
        feet(b, r * 1.15, z, dark);
        b.ellipsoid([0, 0, z + r * 0.62], [r * 1.02, r * 0.98, r * 0.46], { color: dark }, 18, 9);
        b.ellipsoid([r * 0.12, 0, z + r * 0.8], [r * 0.92, r * 0.84, r * 0.26], { color: 0x4c0519, mat: MAT.plain }, 14, 7);
        teeth(b, r * 0.86, r * 0.5, z + r * 0.78, r * 0.36, 5);
        b.ellipsoid([-r * 0.08, 0, z + r * 1.3], [r * 1.06, r * 1.0, r * 0.62], { color: c, part: 3 }, 18, 9);
        teeth(b, r * 0.84, r * 0.6, z + r * 1.12, -r * 0.34, 6, 3);
        eyes(b, s, r * 0.72, r * 0.42, z + r * 1.62, r * 0.13, 3);
        const spikes = isBoss ? 7 : 3;
        for (let i = 0; i < spikes; i++) {
            const k = i - (spikes - 1) / 2;
            const y = (k / spikes) * r * 1.5;
            b.limb([-r * 0.35, y, z + r * 1.7], [-r * 0.95, y * 1.35, z + r * (2.25 + (isBoss ? 0.35 : 0) - Math.abs(k) * 0.12)], r * 0.17, 0.6, { color: isBoss ? 0xfbbf24 : pale, part: 3 }, 6);
        }
        return { geometry: b.build(), height: r * (isBoss ? 2.4 : 2.1) };
    }

    switch (def.shape) {
        case 'wedge': {
            // Lean quadruped, all snout and ears, stretched toward you.
            for (let i = 0; i < 4; i++) {
                const x = (i < 2 ? 0.65 : -0.75) * r;
                const y = (i % 2 ? 1 : -1) * r * 0.42;
                b.limb([x, y, z + r * 0.75], [x + r * 0.05, y * 1.2, z], r * 0.2, r * 0.12, { color: dark, part: i === 0 || i === 3 ? 1 : 2 }, 6);
            }
            b.limb([-r * 1.0, 0, z + r * 0.85], [r * 0.7, 0, z + r * 1.0], r * 0.42, r * 0.52, { color: c }, 10);
            b.ellipsoid([-r * 1.0, 0, z + r * 0.85], [r * 0.42, r * 0.42, r * 0.42], { color: c }, 10, 6);
            b.ellipsoid([r * 1.05, 0, z + r * 1.25], [r * 0.52, r * 0.46, r * 0.42], { color: pale });
            b.limb([r * 1.3, 0, z + r * 1.18], [r * 2.0, 0, z + r * 1.0], r * 0.3, r * 0.1, { color: pale }, 8);
            for (const side of [-1, 1]) b.limb([r * 0.9, side * r * 0.3, z + r * 1.5], [r * 0.45, side * r * 0.62, z + r * 2.3], r * 0.2, 0.4, { color: dark }, 6);
            b.limb([-r * 1.3, 0, z + r * 0.95], [-r * 2.2, 0, z + r * 1.7], r * 0.18, 0.5, { color: dark, part: 5 }, 6);
            eyes(b, s, r * 1.4, r * 0.24, z + r * 1.42, r * 0.12);
            return { geometry: b.build(), height: r * 2.2 };
        }
        case 'stack': {
            // A swaying bell with a glowing payload held overhead.
            b.lathe(0, 0, [[r * 0.95, z], [r * 1.05, z + r * 0.3], [r * 0.7, z + r * 0.8], [r * 0.5, z + r * 1.35], [r * 0.62, z + r * 1.7], [r * 0.5, z + r * 2.05], [0, z + r * 2.2]], (k) => ({ color: k % 2 ? c : dark }), 18);
            for (let i = 0; i < 6; i++) {
                const a = (i / 6) * Math.PI * 2 + 0.3;
                b.limb([Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, z + r * 0.3], [Math.cos(a) * r * 1.45, Math.sin(a) * r * 1.45, z + 1], r * 0.2, r * 0.07, { color: dark, part: i % 2 ? 1 : 2 }, 6);
            }
            for (const side of [-1, 1]) b.limb([r * 0.1, side * r * 0.5, z + r * 1.6], [r * 0.25, side * r * 0.45, z + r * 2.55], r * 0.14, r * 0.1, { color: pale, part: 4 }, 6);
            b.ellipsoid([r * 0.25, 0, z + r * 2.8], [r * 0.44, r * 0.44, r * 0.44], { color: 0xffd08a, glow: 0.75, part: 4 }, 12, 8);
            eyes(b, s, r * 0.55, r * 0.2, z + r * 1.75, r * 0.13);
            return { geometry: b.build(), height: r * 3 };
        }
        default: {
            // Imp: mostly head, all grin, dragging a club nearly its own size.
            feet(b, r * 1.05, z, dark);
            b.ellipsoid([0, 0, z + r * 1.15], [r * 0.98, r * 1.02, r * 0.98], { color: c }, 14, 9);
            b.ellipsoid([r * 0.42, 0, z + r * 0.8], [r * 0.62, r * 0.76, r * 0.52], { color: pale }, 12, 7);
            b.ellipsoid([r * 0.7, 0, z + r * 0.98], [r * 0.36, r * 0.6, r * 0.2], { color: 0x3b0a12, mat: MAT.plain }, 12, 6);
            teeth(b, r * 0.98, r * 0.38, z + r * 1.14, -r * 0.26, 4);
            b.box(r * 0.72, 0, z + r * 1.62, r * 0.36, r * 1.0, r * 0.18, { color: dark }, 0.7);
            for (const side of [-1, 1]) b.limb([-r * 0.05, side * r * 0.85, z + r * 1.45], [-r * 0.45, side * r * 1.75, z + r * 1.85], r * 0.28, 0.5, { color: c }, 6);
            horns(b, r * 0.9, z + r * 1.9, r * 0.75, 0xe7d8b5);
            eyes(b, s, r * 0.84, r * 0.34, z + r * 1.42, r * 0.19);
            b.limb([r * 0.1, -r * 0.95, z + r * 1.0], [r * 0.7, -r * 1.2, z + r * 0.95], r * 0.2, r * 0.17, { color: dark, part: 4 }, 6);
            b.limb([r * 0.7, -r * 1.2, z + r * 0.7], [r * 0.95, -r * 1.3, z + r * 2.3], r * 0.12, r * 0.4, { color: 0x7c5a3a, part: 4 }, 7);
            b.limb([r * 0.1, r * 0.95, z + r * 1.0], [r * 0.6, r * 1.15, z + r * 0.6], r * 0.2, r * 0.18, { color: dark, part: 4 }, 6);
            return { geometry: b.build(), height: r * 2.7 };
        }
    }
}

/** Broken pillars of varying height; `tabletop` turns them into turned-wood terrain pieces. */
export function sculptColumn(radius: number, tabletop: boolean, stone: number): { geometry: Geometry; height: number } {
    const b = new Builder(false, MAT.stone);
    const h = 95 + Math.random() * 85;
    const s = { color: stone };
    const m = tabletop ? MAT.wood : MAT.stone;
    b.lathe(0, 0, [[radius * 1.4, 0], [radius * 1.4, 9], [radius * 1.18, 11], [radius * 1.18, 20], [0, 20]], { ...s, mat: m }, 8);
    // Fluted shaft with a jagged top.
    const seg = 14;
    for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const a2 = ((i + 1) / seg) * Math.PI * 2;
        const k = 0.86;
        const top = h - (tabletop ? 0 : Math.random() * 26);
        const am = (a + a2) / 2;
        const p = (t: number, r: number, z: number): V3 => [Math.cos(t) * r, Math.sin(t) * r, z];
        b.quad(p(a, radius, 20), p(am, radius * k, 20), p(am, radius * k * 0.92, top), p(a, radius * 0.92, top), s);
        b.quad(p(am, radius * k, 20), p(a2, radius, 20), p(a2, radius * 0.92, top), p(am, radius * k * 0.92, top), s);
        b.tri(p(a, radius * 0.92, top), p(a2, radius * 0.92, top), [0, 0, h - 14], { color: shade(stone, 1.15) });
    }
    if (tabletop) b.lathe(0, 0, [[radius, h], [radius * 1.3, h + 8], [radius * 1.3, h + 18], [0, h + 18]], { ...s, mat: m }, 8);
    // Fallen chunks at the foot.
    for (let i = 0; i < 4; i++) {
        const a = Math.random() * 6.28;
        const q = 7 + Math.random() * 11;
        b.box(Math.cos(a) * radius * 1.65, Math.sin(a) * radius * 1.65, 0, q, q * 0.8, q * 0.7, { color: shade(stone, 0.9) }, 0.8, a);
    }
    return { geometry: b.build(), height: h };
}

export function sculptPillar(color: number, risky: boolean, stone: number): Geometry {
    const b = new Builder(true, MAT.stone);
    const s = { color: stone };
    b.box(0, 0, 0, 86, 86, 10, s);
    b.box(0, 0, 10, 66, 66, 12, s);
    // Four posts holding a floating crystal of the Pillar's color.
    for (const [x, y] of [[-24, -24], [24, -24], [24, 24], [-24, 24]]) b.box(x, y, 22, 11, 11, 118, s, 0.75);
    b.box(0, 0, 140, 72, 72, 12, s);
    b.box(0, 0, 152, 50, 50, 10, s, 0.7);
    const gem = { color, glow: 0.85, mat: MAT.plain };
    b.limb([0, 0, 82], [0, 0, 124], 17, 0.5, gem, 6);
    b.limb([0, 0, 82], [0, 0, 42], 17, 0.5, gem, 6);
    if (risky) {
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            b.limb([Math.cos(a) * 34, Math.sin(a) * 34, 146], [Math.cos(a) * 50, Math.sin(a) * 50, 188], 5, 0.4, { color: 0xff3b4e, glow: 0.45, mat: MAT.plain }, 5);
        }
    }
    return b.build();
}

/** Gem that hovers over a drop; bigger with rank. */
export function sculptGem(color: number, rank: number): Geometry {
    const b = new Builder(true, MAT.plain);
    const r = 7 + rank * 1.6;
    b.limb([0, 0, 0], [0, 0, r * 1.7], r, 0.3, { color, glow: 0.7 }, 6);
    b.limb([0, 0, 0], [0, 0, -r * 1.2], r, 0.3, { color, glow: 0.45 }, 6);
    return b.build();
}

export function sculptStation(kind: StationKind, color: number, stone: number): Geometry {
    const b = new Builder(false, MAT.stone);
    const st = { color: stone };
    const tint = { color, mat: MAT.plain };
    const wood = { color: 0x7c5a3a, mat: MAT.plain };
    const lit = { color, glow: 0.8, mat: MAT.plain };
    switch (kind) {
        case 'dungeon': {
            // Stairs down through a toothed arch.
            for (const side of [-1, 1]) {
                b.box(side * 48, -side * 48, 0, 44, 44, 18, st, 0.95);
                b.box(side * 48, -side * 48, 18, 34, 34, 118, st, 0.9);
                b.box(side * 48, -side * 48, 136, 44, 44, 14, st);
                b.limb([side * 48, -side * 48, 150], [side * 48, -side * 48, 196], 11, 0.5, st, 6);
                b.ellipsoid([side * 48 + 14, -side * 48 + 14, 96], [7, 7, 10], { color: 0xffb347, glow: 1.3, mat: MAT.plain }, 8, 6);
            }
            for (let i = 0; i < 9; i++) {
                const a0 = (i / 9) * Math.PI;
                const x = Math.cos(a0 + 0.17) * 48;
                b.box(x, -x, 138 + Math.sin(a0 + 0.17) * 44, 30, 30, 22, st, 0.9);
            }
            const q = 40;
            b.quad([q - 8, -q - 8, 0], [-q - 8, q - 8, 0], [-q - 8, q - 8, 146], [q - 8, -q - 8, 146], { color: shade(color, 0.55), glow: 0.9, mat: MAT.plain });
            for (let i = 0; i < 5; i++) {
                const y = (i - 2) * 15;
                b.limb([y - 4, -y - 4, 150], [y - 4, -y - 4, 118 - (i % 2) * 10], 6, 0.4, { color: 0xf3ead2, mat: MAT.plain }, 6);
            }
            break;
        }
        case 'pillars':
            b.lathe(0, 0, [[64, 0], [64, 9], [54, 11], [0, 11]], st, 10);
            for (let i = 0; i < 6; i++) {
                const a = (i / 6) * Math.PI * 2;
                const h = 62 + (i % 3) * 26;
                b.box(Math.cos(a) * 40, Math.sin(a) * 40, 11, 17, 17, h, st, 0.85, a);
                b.limb([Math.cos(a) * 40, Math.sin(a) * 40, h + 22], [Math.cos(a) * 40, Math.sin(a) * 40, h + 42], 7, 0.4, lit, 6);
            }
            b.ellipsoid([0, 0, 58], [15, 15, 15], lit);
            break;
        case 'chest':
            b.box(0, 0, 0, 52, 86, 30, wood, 1.04);
            for (const y of [-32, 0, 32]) b.box(0, y, 0, 56, 7, 33, { color: 0xd4a13a, mat: MAT.plain }, 1.04);
            b.limb([0, -43, 31], [0, 43, 31], 27, 27, wood, 14);
            for (const y of [-34, -2, 30]) b.limb([0, y, 31], [0, y + 6, 31], 29, 29, { color: 0xd4a13a, mat: MAT.plain }, 14);
            b.box(28, 0, 22, 6, 14, 16, { color: 0xfbbf24, glow: 0.4, mat: MAT.plain });
            break;
        case 'portal':
            b.lathe(0, 0, [[62, 0], [62, 9], [50, 11], [50, 19], [0, 19]], st, 12);
            for (let i = 0; i < 22; i++) {
                const a = (i / 22) * Math.PI * 2;
                const y = Math.cos(a) * 42;
                b.box(y * 0.7, -y * 0.7, 78 + Math.sin(a) * 54, 13, 13, 13, st, 0.85, a);
            }
            b.ellipsoid([0, 0, 84], [24, 24, 44], { color, glow: 0.35, mat: MAT.plain }, 16, 10);
            break;
        case 'blacksmith':
            b.lathe(0, 0, [[26, 0], [22, 24], [0, 24]], wood, 12);
            b.box(0, 0, 24, 30, 48, 10, { color: 0x6b7280, mat: MAT.plain }, 0.8);
            b.box(0, 0, 34, 24, 66, 16, { color: 0x9ca3af, mat: MAT.plain });
            b.limb([0, 33, 44], [0, 60, 46], 9, 1, { color: 0x9ca3af, mat: MAT.plain }, 8);
            b.box(-54, -10, 0, 46, 56, 62, st, 0.85);
            b.box(-54, -10, 62, 30, 34, 60, st, 0.75);
            b.box(-30, -10, 12, 6, 28, 26, { color: 0xff7a1a, glow: 1.4, mat: MAT.plain });
            b.box(0, -8, 50, 7, 34, 5, { color: 0xff9a3c, glow: 1.0, mat: MAT.plain }, 1, 0.3);
            break;
        case 'merchant':
            b.box(0, 0, 0, 46, 104, 36, wood);
            for (const [x, y] of [[-26, -54], [26, -54], [-26, 54], [26, 54]]) b.box(x, y, 0, 6, 6, 104, wood);
            for (let i = 0; i < 6; i++) {
                const y = -50 + i * 20;
                const stripe = i % 2 ? { color: 0xf5f0e0, mat: MAT.plain } : tint;
                b.quad([42, y - 10, 92], [42, y + 10, 92], [0, y + 10, 128], [0, y - 10, 128], stripe);
                b.quad([-42, y + 10, 92], [-42, y - 10, 92], [0, y - 10, 128], [0, y + 10, 128], stripe);
                b.ellipsoid([6 - (i % 2) * 12, y, 42], [7, 7, 7 + (i % 3) * 3], { color: [0xef4444, 0x38bdf8, 0xfbbf24][i % 3], glow: 0.35, mat: MAT.plain }, 8, 6);
            }
            b.ellipsoid([32, 48, 84], [6, 6, 9], { color: 0xffc46b, glow: 1.3, mat: MAT.plain }, 8, 6);
            break;
        case 'questboard':
            for (const side of [-1, 1]) b.box(side * 36, -side * 36, 0, 11, 11, 112, wood, 1);
            b.quad([-38 + 4, 38 + 4, 38], [38 + 4, -38 + 4, 38], [38 + 4, -38 + 4, 104], [-38 + 4, 38 + 4, 104], { color: shade(0x7c5a3a, 0.8), mat: MAT.plain });
            for (let i = 0; i < 5; i++) {
                const k = -26 + i * 13;
                const z = 50 + ((i * 17) % 28);
                b.quad([k - 6 + 6, -k + 6 + 6, z], [k + 6 + 6, -k - 6 + 6, z + 2], [k + 5 + 6, -k - 5 + 6, z + 20], [k - 6 + 6, -k + 6 + 6, z + 18], { color: i === 2 ? color : 0xf5efdc, glow: i === 2 ? 0.4 : 0.05, mat: MAT.plain });
            }
            b.box(0, 0, 108, 12, 124, 9, wood, 1, Math.PI / 4);
            break;
    }
    return b.build();
}
