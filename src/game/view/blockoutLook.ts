/**
 * Greybox look: simple lit prisms, no art assets. Deliberately neutral — it
 * exists to make shape, depth, facing and timing readable while the real art
 * direction is undecided, NOT to be a style. Silhouette and color each carry
 * one meaning: shape = what it does, warm = hostile, white = you.
 */
import { Container, Graphics, GraphicsContext } from 'pixi.js';
import type { ArenaLayout } from '../combat/arena.ts';
import type { EnemyDef } from '../data/types.ts';
import { project, type Vec } from './iso.ts';
import type { ActorPose, ActorView, HeroView, Look, PropView, StationKind } from './look.ts';

function shade(color: number, f: number): number {
    const ch = (s: number) => Math.min(255, Math.round(((color >> s) & 0xff) * f));
    return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Regular footprint polygon on the ground plane. */
function ngon(n: number, r: number, turn = 0, cx = 0, cy = 0): Vec[] {
    return Array.from({ length: n }, (_, i) => {
        const a = turn + (i / n) * Math.PI * 2;
        return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
    });
}
function rect(w: number, d: number, cx = 0, cy = 0): Vec[] {
    return [
        { x: cx - w / 2, y: cy - d / 2 },
        { x: cx + w / 2, y: cy - d / 2 },
        { x: cx + w / 2, y: cy + d / 2 },
        { x: cx - w / 2, y: cy + d / 2 },
    ];
}

/** The only 3D primitive: extrude a convex footprint from z0 to z1, optionally tapered. `flat` skips lighting (used for hit flashes). */
function prism(g: GraphicsContext, foot: Vec[], z0: number, z1: number, color: number, taper = 1, flat = false): void {
    const cx = foot.reduce((s, p) => s + p.x, 0) / foot.length;
    const cy = foot.reduce((s, p) => s + p.y, 0) / foot.length;
    const top = foot.map((p) => ({ x: cx + (p.x - cx) * taper, y: cy + (p.y - cy) * taper }));
    foot.forEach((a, i) => {
        const j = (i + 1) % foot.length;
        const b = foot[j];
        const nx = b.y - a.y;
        const ny = a.x - b.x;
        if (nx + ny <= 0) return; // faces away from the camera
        const len = Math.hypot(nx, ny) || 1;
        const light = 0.5 + 0.28 * (ny / len) - 0.12 * (nx / len); // key light from screen-left
        const p = [project(a.x, a.y, z0), project(b.x, b.y, z0), project(top[j].x, top[j].y, z1), project(top[i].x, top[i].y, z1)];
        g.poly(p.flatMap((v) => [v.x, v.y])).fill(flat ? color : shade(color, light));
    });
    g.poly(top.flatMap((p) => { const v = project(p.x, p.y, z1); return [v.x, v.y]; })).fill(color);
}

type Sculpt = (g: GraphicsContext, color: (c: number) => number, flat: boolean) => void;

interface Body {
    lit: GraphicsContext;
    flash: GraphicsContext;
}
function sculpt(fn: Sculpt): Body {
    const lit = new GraphicsContext();
    const flash = new GraphicsContext();
    fn(lit, (c) => c, false);
    fn(flash, () => 0xffffff, true);
    return { lit, flash };
}

/** Enemy silhouettes by attack role — shape tells you what's about to happen. */
function enemySculpt(def: EnemyDef, isBoss: boolean): { body: Sculpt; height: number } {
    const r = def.radius;
    const c0 = def.color;
    if (isBoss) {
        const h = r * 2.1;
        return {
            height: h,
            body: (g, c, flat) => {
                prism(g, ngon(8, r, 0.4), 0, h * 0.55, c(shade(c0, 0.8)), 0.92, flat);
                prism(g, ngon(8, r * 0.78, 0.4), h * 0.55, h, c(c0), 0.7, flat);
                for (const p of ngon(4, r * 0.62, 0)) prism(g, ngon(4, r * 0.16, 0, p.x, p.y), h * 0.9, h * 1.3, c(0xfbbf24), 0.1, flat);
            },
        };
    }
    switch (def.shape) {
        case 'wedge': // darts at you
            return { height: r * 1.5, body: (g, c, flat) => prism(g, ngon(3, r * 1.25, Math.PI / 4), 0, r * 1.5, c(c0), 0.35, flat) };
        case 'stack': // lobs from a distance
            return {
                height: r * 2.4,
                body: (g, c, flat) => {
                    prism(g, ngon(12, r), 0, r * 0.8, c(shade(c0, 0.75)), 0.85, flat);
                    prism(g, ngon(12, r * 0.72), r * 0.8, r * 1.7, c(c0), 0.8, flat);
                    prism(g, ngon(12, r * 0.42), r * 1.7, r * 2.4, c(shade(c0, 1.25)), 0.6, flat);
                },
            };
        case 'slab': // slow, heavy
            return {
                height: r * 1.9,
                body: (g, c, flat) => {
                    prism(g, rect(r * 1.8, r * 1.8), 0, r * 0.9, c(shade(c0, 0.75)), 1, flat);
                    prism(g, rect(r * 1.9, r * 1.9), r * 1.05, r * 1.9, c(c0), 0.85, flat);
                },
            };
        default: // 'stub' — basic melee
            return { height: r * 1.8, body: (g, c, flat) => prism(g, ngon(6, r), 0, r * 1.8, c(c0), 0.7, flat) };
    }
}

function shadowOf(r: number): Graphics {
    return new Graphics().ellipse(0, 0, r * 1.25, r * 0.62).fill({ color: 0x000000, alpha: 0.34 });
}

/** Shared walk/lean/squash/flash behavior for every body, including the hero's. */
function createActor(body: Body, radius: number, height: number, showHp: boolean, eyeColor: number): ActorView & { rig: Container } {
    const root = new Container();
    const shadow = shadowOf(radius);
    const rig = new Container();
    const lit = new Graphics(body.lit);
    const flash = new Graphics(body.flash);
    flash.alpha = 0;
    const eyeR = Math.max(2.2, radius * 0.14);
    const eyes = [0, 1].map(() => new Graphics().circle(0, 0, eyeR).fill(eyeColor));
    rig.addChild(lit, ...eyes, flash);
    root.addChild(shadow, rig);

    let bar: Graphics | null = null;
    if (showHp) {
        const w = Math.max(28, radius * 1.8);
        bar = new Graphics().rect(0, 0, w, 4).fill(0xffffff);
        const back = new Graphics().rect(-1, -1, w + 2, 6).fill({ color: 0x000000, alpha: 0.6 });
        const holder = new Container();
        holder.position.set(-w / 2, -height - 16);
        holder.addChild(back, bar);
        holder.visible = false;
        root.addChild(holder);
    }

    let stride = Math.random() * 6;
    let squash = 0;
    let glow = 0;

    return {
        root,
        rig,
        update(pose, dt) {
            stride += dt * (6 + pose.moving * 9);
            const hop = Math.abs(Math.sin(stride)) * pose.moving * Math.min(9, radius * 0.45);
            const breathe = Math.sin(stride * 0.5) * 0.02;
            squash *= Math.exp(-14 * dt);
            glow = Math.max(0, glow - dt * 7);

            // Anticipation crouches; hits squash wide; both conserve volume.
            const crouch = pose.windup * 0.26;
            const sy = 1 + breathe - squash * 0.35 - crouch;
            rig.scale.set(1 + squash * 0.3 + crouch * 0.6, sy);
            const f = project(pose.facing.x, pose.facing.y);
            rig.skew.x = -f.x * 0.16 * pose.moving + f.x * 0.22 * pose.windup;
            rig.position.set(pose.windup > 0.6 ? Math.sin(stride * 9) * 1.6 : 0, -pose.z - hop);
            const airborne = Math.max(0.45, 1 - (pose.z + hop) / 160);
            shadow.scale.set(airborne);

            lit.tint = pose.tint;
            flash.alpha = Math.max(glow, pose.windup > 0 ? pose.windup * 0.35 : 0);

            eyes.forEach((eye, i) => {
                const side = i === 0 ? -1 : 1;
                const ex = pose.facing.x * radius * 0.72 - pose.facing.y * side * radius * 0.34;
                const ey = pose.facing.y * radius * 0.72 + pose.facing.x * side * radius * 0.34;
                const p = project(ex, ey, height * 0.66);
                eye.position.set(p.x, p.y);
                eye.visible = ex + ey > -radius * 0.25;
            });

            if (bar) {
                bar.parent!.visible = pose.hp < 0.999;
                bar.scale.x = Math.max(0, pose.hp);
            }
        },
        hit(strength) {
            squash = Math.min(1, squash + 0.5 + strength * 0.5);
            glow = 1;
        },
        destroy() {
            root.destroy({ children: true });
        },
    };
}

export function createBlockoutLook(): Look {
    const bodies = new Map<string, Body & { height: number }>();
    const HERO_R = 17;
    const HERO_H = 40;
    const heroBody = sculpt((g, c, flat) => {
        prism(g, ngon(8, HERO_R, 0.4), 0, 24, c(0xd6d3d1), 0.85, flat);
        prism(g, ngon(8, HERO_R * 0.72, 0.4), 24, HERO_H, c(0xffffff), 0.75, flat);
    });

    function prop(draw: (g: GraphicsContext) => void, footprint: number, glowColor: number): PropView {
        const root = new Container();
        const halo = new Graphics().ellipse(0, 0, footprint * 2, footprint).fill({ color: glowColor, alpha: 0.28 });
        halo.visible = false;
        const ctx = new GraphicsContext();
        draw(ctx);
        const body = new Graphics(ctx);
        // The context isn't shared, so it dies with the view.
        body.on('destroyed', () => ctx.destroy());
        const shadow = shadowOf(footprint);
        root.addChild(halo, shadow, body);
        return {
            root,
            setRise(a) {
                body.scale.y = Math.max(0.001, a);
                shadow.alpha = a;
                body.visible = a > 0.01;
            },
            setHighlight(on) {
                halo.visible = on;
                body.scale.x = on ? 1.06 : 1;
            },
        };
    }

    return {
        background: 0x08090d,
        fontFamily: 'Arial Black, Arial, sans-serif',
        danger: 0xff3b4e,

        arenaFloor(layout: ArenaLayout, accent: number) {
            const g = new Graphics();
            const s = layout.size;
            // Slab sides give the floor weight; the void below keeps focus on it.
            const side = new GraphicsContext();
            prism(side, [{ x: 0, y: 0 }, { x: s, y: 0 }, { x: s, y: s }, { x: 0, y: s }], -60, 0, 0x1c1f29);
            const slab = new Graphics(side);
            slab.on('destroyed', () => side.destroy());
            const n = 15;
            const t = s / n;
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < n; j++) {
                    const v = 0.93 + 0.14 * Math.abs(Math.sin(i * 12.99 + j * 78.23));
                    const base = (i + j) % 2 === 0 ? 0x232733 : 0x1f232e;
                    const pad = 1.5;
                    const c = [[i * t + pad, j * t + pad], [(i + 1) * t - pad, j * t + pad], [(i + 1) * t - pad, (j + 1) * t - pad], [i * t + pad, (j + 1) * t - pad]];
                    g.poly(c.flatMap(([x, y]) => { const p = project(x, y); return [p.x, p.y]; })).fill(shade(base, v));
                }
            }
            const edge = [[0, 0], [s, 0], [s, s], [0, s]].flatMap(([x, y]) => { const p = project(x, y); return [p.x, p.y]; });
            g.poly(edge).stroke({ width: 5, color: accent, alpha: 0.7 });
            const root = new Container();
            root.addChild(slab, g);
            return root;
        },

        hubFloor(radius: number, center: Vec) {
            const ctx = new GraphicsContext();
            prism(ctx, ngon(48, radius, 0, center.x, center.y), -70, 0, 0x1f232e);
            const g = new Graphics(ctx);
            g.on('destroyed', () => ctx.destroy());
            const c = project(center.x, center.y);
            const rings = new Graphics();
            for (const [f, a] of [[0.94, 0.16], [0.6, 0.1], [0.24, 0.2]]) {
                rings.ellipse(c.x, c.y, radius * f, (radius * f) / 2).stroke({ width: 3, color: 0xffffff, alpha: a });
            }
            const root = new Container();
            root.addChild(g, rings);
            return root;
        },

        hero(): HeroView {
            const actor = createActor(heroBody, HERO_R, HERO_H, false, 0x18181b);
            // Oversized hammer orbiting the body: its angle on the ground plane IS the swing.
            const hammer = new Container();
            const hg = new Graphics()
                .roundRect(-3, -58, 6, 60, 2).fill(0x78716c)
                .roundRect(-19, -78, 38, 26, 4).fill(0xb45309)
                .roundRect(-19, -78, 38, 11, 4).fill(0xf59e0b);
            hammer.addChild(hg);
            const behind = new Container();
            const front = new Container();
            actor.rig.addChildAt(behind, 0);
            actor.rig.addChild(front);
            front.addChild(hammer);
            let swingT = 0;
            let swingLen = 1;
            let raise = 0;
            let rest = 0;
            return {
                root: actor.root,
                update(pose: ActorPose, dt: number) {
                    actor.update(pose, dt);
                    const face = Math.atan2(pose.facing.y, pose.facing.x);
                    // Shortest-path ease so turning drags the hammer behind you.
                    let diff = face + 1.9 - rest;
                    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
                    rest += diff * (1 - Math.exp(-14 * dt));
                    let a = rest;
                    let lift = 0;
                    if (swingT > 0) {
                        swingT = Math.max(0, swingT - dt);
                        const k = 1 - swingT / swingLen;
                        a += Math.PI * 2 * (1 - Math.pow(1 - k, 3)); // fast start, settles into rest
                        lift = Math.sin(k * Math.PI);
                    }
                    const hand = project(Math.cos(a) * 15, Math.sin(a) * 15, 16);
                    const tip = project(Math.cos(a), Math.sin(a));
                    hammer.position.set(hand.x, hand.y);
                    // Rest: tilted over the shoulder. Swing: laid flat along the arc. Slam: straight up.
                    const flat = Math.atan2(tip.y, tip.x) + Math.PI / 2;
                    const tilt = tip.x * 0.9;
                    hammer.rotation = (tilt + (flat - tilt) * lift) * (1 - raise);
                    hammer.scale.set(1 + lift * 0.18 + raise * 0.35);
                    hammer.y -= raise * 22;
                    const back = Math.cos(a) + Math.sin(a) < -0.1 && raise < 0.5;
                    const home = back ? behind : front;
                    if (hammer.parent !== home) home.addChild(hammer);
                },
                swing(seconds) {
                    swingLen = seconds;
                    swingT = seconds;
                },
                setSlam(r) {
                    raise = r;
                },
                hit: actor.hit,
                destroy: actor.destroy,
            };
        },

        enemy(def, isBoss) {
            let body = bodies.get(def.id);
            if (!body) {
                const s = enemySculpt(def, isBoss);
                body = { ...sculpt(s.body), height: s.height };
                bodies.set(def.id, body);
            }
            return createActor(body, def.radius, body.height, !isBoss, 0xffffff);
        },

        column(radius) {
            return prop((g) => {
                prism(g, ngon(10, radius * 1.15), 0, 14, 0x3a3f4f);
                prism(g, ngon(10, radius * 0.9), 14, 105, 0x4a5064, 0.94);
                prism(g, ngon(10, radius * 1.05), 105, 120, 0x5b627a);
            }, radius, 0xffffff);
        },

        pillar(color, risky) {
            return prop((g) => {
                prism(g, rect(76, 76), 0, 14, risky ? 0x7f1d1d : 0x3a3f4f);
                prism(g, rect(44, 44), 14, 130, color, 0.9);
                prism(g, rect(60, 60), 130, 146, shade(color, 1.2));
                if (risky) for (const p of ngon(4, 34, Math.PI / 4)) prism(g, ngon(4, 7, 0, p.x, p.y), 146, 178, 0xff3b4e, 0.1);
            }, 48, color);
        },

        station(kind: StationKind, color: number) {
            const shapes: Record<StationKind, (g: GraphicsContext) => void> = {
                pillars: (g) => {
                    prism(g, rect(26, 26, 38, -38), 0, 105, color, 0.9);
                    prism(g, rect(26, 26, -38, 38), 0, 105, color, 0.9);
                    prism(g, rect(26, 26), 0, 140, shade(color, 1.15), 0.9);
                },
                dungeon: (g) => {
                    prism(g, rect(34, 34, 52, -52), 0, 150, 0x3a3f4f, 0.95);
                    prism(g, rect(34, 34, -52, 52), 0, 150, 0x3a3f4f, 0.95);
                    const a = project(40, -40);
                    const b = project(-40, 40);
                    g.poly([a.x, a.y, a.x, a.y - 118, 0, -140, b.x, b.y - 118, b.x, b.y]).fill(color);
                    prism(g, ngon(4, 24, 0), 146, 190, color, 0.1);
                },
                chest: (g) => {
                    prism(g, rect(54, 84), 0, 32, color);
                    prism(g, rect(58, 88), 32, 52, shade(color, 1.25), 0.8);
                },
                portal: (g) => {
                    prism(g, ngon(16, 52), 0, 14, 0x3a3f4f);
                    g.ellipse(0, -78, 34, 58).fill({ color, alpha: 0.75 }).ellipse(0, -78, 34, 58).stroke({ width: 6, color: shade(color, 1.4) });
                },
                blacksmith: (g) => {
                    prism(g, rect(44, 44), 0, 26, 0x3a3f4f, 0.8);
                    prism(g, rect(40, 92), 26, 54, color);
                },
                merchant: (g) => {
                    prism(g, rect(50, 100), 0, 40, 0x57534e);
                    prism(g, rect(76, 120), 92, 116, color, 0.55);
                },
                questboard: (g) => {
                    prism(g, rect(12, 12, 36, -36), 0, 100, 0x57534e);
                    prism(g, rect(12, 12, -36, 36), 0, 100, 0x57534e);
                    g.roundRect(-52, -108, 104, 62, 4).fill(color).rect(-38, -96, 32, 38).fill(0xf5f5f4).rect(6, -92, 30, 28).fill(0xf5f5f4);
                },
            };
            return prop(shapes[kind], 58, color);
        },

        loot(color, rank) {
            const root = new Container();
            if (rank >= 2) {
                // Beam height is the rarity read from across the room.
                const h = 90 + rank * 75;
                for (const [w, a] of [[22, 0.12], [10, 0.25], [4, 0.6]]) root.addChild(new Graphics().rect(-w / 2, -h, w, h).fill({ color, alpha: a }));
            }
            root.addChild(new Graphics().ellipse(0, 0, 24, 12).fill({ color, alpha: 0.25 }));
            const s = 8 + rank * 1.5;
            root.addChild(new Graphics().poly([0, -s * 2.6, s, -s * 1.3, 0, 0, -s, -s * 1.3]).fill(color).poly([0, -s * 2.6, s, -s * 1.3, 0, -s * 1.3]).fill(shade(color, 1.4)));
            return root;
        },

        projectile(color, hostile) {
            const r = hostile ? 9 : 6;
            return new Graphics().circle(0, 0, r * 1.9).fill({ color, alpha: 0.25 }).circle(0, 0, r).fill(color).circle(0, 0, r * 0.5).fill(0xffffff);
        },

        destroy() {
            for (const b of [...bodies.values(), heroBody]) {
                b.lit.destroy();
                b.flash.destroy();
            }
            bodies.clear();
        },
    };
}
