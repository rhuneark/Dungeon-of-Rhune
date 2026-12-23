/**
 * The three candidate art directions. They share models and engine; what
 * separates them is the light setup, how things move, how things die, and
 * what the floor remembers:
 *
 *  ink       dark cores wrapped in flowing strokes; kills splash ink that
 *            stays, spreads and glows
 *  tabletop  carved pieces that hop on round bases and topple; one candle
 *            throws long shadows; spilled paint
 *  light     near-black; the hero carries the only real light, colored and
 *            patterned by the build; kills leave embers you can see by
 */
import { Container, Geometry, Graphics, type Renderer } from 'pixi.js';
import { ARENA_SIZE } from '../../combat/arena.ts';
import type { Element } from '../../data/types.ts';
import { project } from '../iso.ts';
import type { ActorView, HeroView, Look, LookId, PropView } from '../look.ts';
import { shade } from './builder.ts';
import { CANDLE, roundFloor, ruins, squareFloor, table } from './environments.ts';
import { sculptColumn, sculptEnemy, sculptGem, sculptHammer, sculptHero, sculptPillar, sculptStation, type SculptStyle } from './sculpts.ts';
import { LitWorld, type LightSource, type LitMesh } from './world.ts';

interface StyleSpec {
    shader: 0 | 1 | 2;
    background: number;
    floor: number;
    stone: number;
    lamp: number;
    sculpt: SculptStyle;
    sparks: Look['sparks'];
    /** Per second; how fast the floor forgets. */
    paintFade: number;
    font: string;
}

const STYLES: Record<LookId, StyleSpec> = {
    ink: {
        shader: 0, background: 0x07060f, floor: 0x3d3f56, stone: 0x43465e, lamp: 0x8b7cf6,
        sculpt: { flat: false, base: false, eye: 0xffffff, eyeGlow: 1.2, heroGlow: 0.42 },
        sparks: { shape: 'drop', additive: true }, paintFade: 0.013, font: 'Arial Black, Arial, sans-serif',
    },
    tabletop: {
        shader: 1, background: 0x0e0704, floor: 0x9c8f7a, stone: 0x9a9184, lamp: 0xffb545,
        sculpt: { flat: true, base: true, eye: 0xfffbeb, eyeGlow: 0.15, heroGlow: 0 },
        sparks: { shape: 'chip', additive: false }, paintFade: 0.01, font: 'Georgia, serif',
    },
    light: {
        shader: 2, background: 0x010204, floor: 0x8d95a8, stone: 0x868da0, lamp: 0x31456e,
        sculpt: { flat: true, base: false, eye: 0xffe9c9, eyeGlow: 1.7, heroGlow: 0 },
        sparks: { shape: 'shard', additive: true }, paintFade: 0.07, font: 'Arial Black, Arial, sans-serif',
    },
};

interface Dying {
    root: Container;
    mesh: LitMesh;
    t: number;
    fell: boolean;
    vx: number;
    vy: number;
}

/** Figures are drawn larger than their footprint; hitboxes and telegraphs don't change. */
const FIGURE = 1.32;

function approachAngle(from: number, to: number, k: number): number {
    const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    return from + d * k;
}

export function createLitLook(id: LookId, renderer: Renderer): Look {
    const style = STYLES[id];
    const lit = new LitWorld(renderer, style.shader, ARENA_SIZE, style.background, style.paintFade);
    const owned: Geometry[] = [];
    const cache = new Map<string, { geometry: Geometry; height: number }>();
    const keep = (g: Geometry) => {
        owned.push(g);
        return g;
    };
    const statics: LitMesh[] = [];
    const gems: { mesh: LitMesh; phase: number }[] = [];
    let dying: Dying[] = [];
    let essence = 0xffe9c4;
    let motes: number[] = [];
    let time = 0;
    let stepTimer = 0;
    const last = { x: 0, y: 0 };

    function environment(floorGeo: Geometry, around: Geometry): Container {
        const root = new Container();
        const env = lit.mesh(keep(around), 1);
        const floor = lit.mesh(keep(floorGeo), 1, false);
        root.addChild(env.node, floor.node);
        statics.push(env, floor);
        return root;
    }

    function actor(sculpt: { geometry: Geometry; height: number }, radius: number, showHp: boolean): ActorView & { mesh: LitMesh; yaw(): number } {
        const root = new Container();
        const contact = new Graphics().ellipse(0, 0, radius * 1.3, radius * 0.65).fill({ color: 0x000000, alpha: id === 'light' ? 0.25 : 0.38 });
        const mesh = lit.mesh(sculpt.geometry, radius);
        root.addChild(contact, mesh.node);

        let bar: Graphics | null = null;
        if (showHp) {
            const w = Math.max(30, radius * 1.8);
            const holder = new Container();
            holder.position.set(-w / 2, -sculpt.height * FIGURE - 12);
            holder.addChild(new Graphics().rect(-1, -1, w + 2, 6).fill({ color: 0x000000, alpha: 0.7 }));
            bar = new Graphics().rect(0, 0, w, 4).fill(0xffffff);
            holder.addChild(bar);
            holder.visible = false;
            root.addChild(holder);
        }

        const p = mesh.pose;
        p.stride = Math.random() * 6;
        p.yaw = Math.random() * 6;
        let squash = 0;
        return {
            root,
            mesh,
            yaw: () => p.yaw,
            update(pose, dt) {
                p.yaw = approachAngle(p.yaw, Math.atan2(pose.facing.y, pose.facing.x), 1 - Math.exp(-13 * dt));
                p.stride += dt * (2 + pose.moving * 12);
                squash *= Math.exp(-13 * dt);
                p.flash = Math.max(0, p.flash - dt * 7);
                p.windup = pose.windup;
                p.tint = pose.tint;
                const beat = Math.abs(Math.sin(p.stride));
                if (id === 'tabletop') {
                    // A piece being walked across the board by an invisible hand.
                    p.moving = 0;
                    p.z = pose.z + beat * pose.moving * 9;
                    p.pitch = Math.sin(p.stride) * 0.16 * pose.moving - pose.windup * 0.34;
                } else {
                    p.moving = pose.moving;
                    p.z = pose.z + beat * pose.moving * radius * 0.16;
                    p.pitch = 0.16 * pose.moving - pose.windup * 0.24;
                }
                if (pose.windup > 0.65) p.pitch += Math.sin(time * 60) * 0.03;
                const breathe = Math.sin(time * 2.4 + p.stride * 0.1) * 0.015;
                p.wide = FIGURE * (1 + squash * 0.28 + pose.windup * 0.1);
                p.tall = FIGURE * (1 + breathe - squash * 0.34 - pose.windup * 0.1);
                contact.scale.set(Math.max(0.4, 1 - p.z / 140));
                mesh.sync();
                if (bar) {
                    bar.parent!.visible = pose.hp < 0.999;
                    bar.scale.x = Math.max(0, pose.hp);
                }
            },
            hit(strength) {
                squash = Math.min(1, squash + 0.45 + strength * 0.5);
                p.flash = 0.85;
            },
            die(away, fell) {
                contact.visible = false;
                if (bar) bar.parent!.visible = false;
                root.scale.set(1);
                const speed = 90 + Math.random() * 60;
                // Fall away from the blow: the topple is backwards, so face into it.
                if (id === 'tabletop' && !fell) p.yaw = Math.atan2(-away.y, -away.x);
                dying.push({ root, mesh, t: 0, fell, vx: away.x * speed, vy: away.y * speed });
            },
        };
    }

    function stepDying(dt: number) {
        dying = dying.filter((d) => {
            if (d.root.destroyed) return false;
            d.t += dt;
            const p = d.mesh.pose;
            let life = 0.42;
            p.windup = 0;
            if (d.fell) {
                life = 0.8;
                p.falling = true;
                p.z = -520 * d.t * d.t;
                p.yaw += dt * 6;
                p.pitch -= dt * 5;
                d.root.alpha = Math.max(0, 1 - Math.max(0, d.t - 0.3) * 2.2);
            } else if (id === 'tabletop') {
                life = 3.6;
                p.flash = Math.max(0, p.flash - dt * 7);
                // Tip, clack, one bounce, lie still, sink into the board.
                const k = Math.min(1, d.t / 0.3);
                const bounce = d.t > 0.3 && d.t < 0.55 ? Math.sin(((d.t - 0.3) / 0.25) * Math.PI) * 0.22 : 0;
                p.pitch = -(k * k * 1.5 - bounce);
                p.z = 6 + (d.t < 0.3 ? Math.sin(k * Math.PI) * 24 : 0) - Math.max(0, d.t - 2.8) * 45;
                p.wide = p.tall = FIGURE;
                const slide = Math.exp(-d.t * 5) * dt;
                moveOnGround(d.root, d.vx * slide, d.vy * slide);
            } else if (id === 'ink') {
                // Loses its shape and becomes the puddle.
                const k = d.t / life;
                p.tall = FIGURE * Math.max(0.02, 1 - k * k * 1.05);
                p.wide = FIGURE * (1 + k * 0.9);
                p.dissolve = k * 0.85;
                p.flash = Math.max(0, 0.7 - k * 2);
            } else {
                // Everything it hid goes up as light.
                const k = d.t / life;
                p.dissolve = k;
                p.z = k * k * 46;
                p.tall = FIGURE * (1 + k * 0.5);
                p.flash = 0.7 * (1 - k);
            }
            if (d.t >= life) {
                d.root.destroy({ children: true });
                return false;
            }
            d.mesh.sync();
            return true;
        });
    }

    function orbit(i: number) {
        const a = time * 1.7 + (i / Math.max(1, motes.length)) * Math.PI * 2;
        return { x: Math.cos(a) * 40, y: Math.sin(a) * 40, z: 40 + Math.sin(time * 2.3 + i * 2) * 9 };
    }

    function moveOnGround(node: Container, dx: number, dy: number) {
        node.position.x += (dx - dy) * Math.SQRT1_2;
        node.position.y += ((dx + dy) * Math.SQRT1_2) / 2;
    }

    function prop(geometry: Geometry, height: number, footprint: number): PropView {
        const root = new Container();
        const mesh = lit.mesh(geometry, footprint);
        root.addChild(mesh.node);
        root.once('destroyed', () => {
            const i = statics.indexOf(mesh);
            if (i >= 0) statics.splice(i, 1);
            geometry.destroy(true);
        });
        statics.push(mesh);
        return {
            root,
            height,
            setRise(a) {
                mesh.pose.tall = Math.max(0.001, a);
                mesh.node.visible = a > 0.01;
            },
            setHighlight(on) {
                mesh.pose.flash = on ? 0.13 : 0;
            },
        };
    }

    return {
        id,
        background: style.background,
        fontFamily: style.font,
        danger: 0xff3b4e,
        sparks: style.sparks,

        arenaFloor(size, accent) {
            lit.setAccent(accent);
            return environment(squareFloor(size, style.floor), id === 'tabletop' ? table(size) : ruins(size, style.stone, style.lamp));
        },
        hubFloor(radius, c) {
            const round = { radius, cx: c.x, cy: c.y };
            lit.setAccent(style.lamp);
            return environment(roundFloor(radius, c.x, c.y, style.floor), id === 'tabletop' ? table(0, round) : ruins(0, style.stone, style.lamp, round));
        },

        hero(): HeroView {
            const sculpt = sculptHero(style.sculpt);
            keep(sculpt.geometry);
            const body = actor(sculpt, 17, false);
            const hammer = lit.mesh(keep(sculptHammer(style.sculpt)), 0);
            body.root.addChild(hammer.node);
            const h = hammer.pose;
            // Carved-from-light wears its build: one orbiting ember per color.
            const embers = [0, 1, 2].map(() => {
                const g = new Graphics().circle(0, 0, 9).fill({ color: 0xffffff, alpha: 0.18 }).circle(0, 0, 4).fill(0xffffff);
                g.blendMode = 'add';
                body.root.addChild(g);
                return g;
            });
            let swingT = 0;
            let swingLen = 1;
            let raise = 0;
            return {
                root: body.root,
                update(pose, dt) {
                    body.update(pose, dt);
                    const face = body.yaw();
                    let a = face + 2.35; // slung over the shoulder
                    let lift = 0;
                    if (swingT > 0) {
                        swingT = Math.max(0, swingT - dt);
                        const k = 1 - swingT / swingLen;
                        a += Math.PI * 2 * (1 - Math.pow(1 - k, 3));
                        lift = Math.sin(Math.min(1, k * 1.25) * Math.PI);
                    }
                    h.yaw = a;
                    h.pitch = (-0.85 * (1 - lift) - 0.04 * lift) * (1 - raise) - 1.35 * raise;
                    h.ox = Math.cos(a) * 14;
                    h.oy = Math.sin(a) * 14;
                    h.oz = 34 + raise * 22 - lift * 6;
                    h.wide = h.tall = 1.1 + lift * 0.22 + raise * 0.4;
                    h.z = body.mesh.pose.z;
                    h.flash = body.mesh.pose.flash * 0.5;
                    hammer.sync();
                    embers.forEach((g, i) => {
                        g.visible = id === 'light' && i < motes.length;
                        const o = orbit(i);
                        const at = project(o.x, o.y, o.z);
                        g.position.set(at.x, at.y);
                        g.tint = motes[i] ?? 0xffffff;
                    });
                },
                swing(seconds) {
                    swingLen = seconds;
                    swingT = seconds;
                },
                setSlam(r) {
                    raise = r;
                },
                hit: body.hit,
                die: body.die,
            };
        },

        enemy(def, isBoss) {
            let s = cache.get(def.id);
            if (!s) {
                s = sculptEnemy(def, isBoss, style.sculpt);
                keep(s.geometry);
                cache.set(def.id, s);
            }
            return actor(s, def.radius, !isBoss);
        },

        column(radius) {
            const s = sculptColumn(radius, id === 'tabletop', style.stone);
            return prop(s.geometry, s.height, radius);
        },
        pillar: (color, risky) => prop(sculptPillar(color, risky, style.stone), 160, 48),
        station: (kind, color) => prop(sculptStation(kind, color, style.stone), 110, 50),

        loot(color, rank) {
            const root = new Container();
            if (rank >= 1) {
                // Beam height is the rarity, readable from across the room.
                const h = 70 + rank * 80;
                for (const [w, a] of [[26, 0.08], [12, 0.16], [4, 0.5]]) {
                    const beam = new Graphics().rect(-w / 2, -h, w, h).fill({ color, alpha: a });
                    beam.blendMode = 'add';
                    root.addChild(beam);
                }
            }
            const geometry = sculptGem(color, rank);
            const mesh = lit.mesh(geometry, 10);
            root.addChild(mesh.node);
            const entry = { mesh, phase: Math.random() * 6 };
            gems.push(entry);
            root.once('destroyed', () => {
                gems.splice(gems.indexOf(entry), 1);
                geometry.destroy(true);
            });
            return root;
        },

        projectile(color, hostile) {
            const r = hostile ? 9 : 6;
            const g = new Graphics().circle(0, 0, r * 2.6).fill({ color, alpha: 0.16 }).circle(0, 0, r * 1.6).fill({ color, alpha: 0.35 }).circle(0, 0, r).fill(color).circle(0, 0, r * 0.5).fill(0xffffff);
            g.blendMode = 'add';
            return g;
        },

        setEssence({ colors, elements }) {
            motes = colors;
            const count = (e: Element) => elements.filter((x) => x === e).length;
            const total = Math.max(1, elements.length);
            const part = (e: Element) => Math.min(1, (count(e) / total) * 1.5);
            lit.setEssence(colors, [part('fire'), part('ice'), part('lightning'), Math.max(part('arcane'), part('poison') * 0.6)]);
            const mix = colors.reduce((m, c) => [m[0] + ((c >> 16) & 255), m[1] + ((c >> 8) & 255), m[2] + (c & 255)], [0, 0, 0]);
            const peak = Math.max(...mix, 1);
            const k = mix.map((v) => Math.round((v / peak) * 255));
            essence = (k[0] << 16) | (k[1] << 8) | k[2];
        },

        mark(kind, x, y, color, size, dir) {
            const ahead = (d: number) => (dir ? { x: x + dir.x * d, y: y + dir.y * d } : { x, y });
            if (kind === 'slam') {
                lit.flash(x, y, id === 'tabletop' ? 0xffd9a0 : essence, size * 3, id === 'light' ? 5 : 2.6, 0.7);
                if (id === 'ink') {
                    for (let i = 0; i < 16; i++) {
                        const a = (i / 16) * Math.PI * 2;
                        lit.stamp(x + Math.cos(a) * size * 0.72, y + Math.sin(a) * size * 0.72, size * 0.26, essence, 0.75, { x: Math.cos(a), y: Math.sin(a) });
                    }
                    lit.stamp(x, y, size * 0.5, essence, 0.6);
                }
                if (id === 'light') for (let i = 0; i < 8; i++) lit.stamp(x + Math.cos(i * 0.785) * size * 0.7, y + Math.sin(i * 0.785) * size * 0.7, size * 0.3, essence, 0.55, { x: Math.cos(i * 0.785), y: Math.sin(i * 0.785) });
                return;
            }
            if (kind === 'death') {
                const at = ahead(size * 1.1);
                if (id === 'light') {
                    lit.flash(x, y, color, 330, 3.2, 0.9);
                    lit.stamp(at.x, at.y, size * 1.9, color, 0.8);
                } else {
                    lit.stamp(at.x, at.y, size * (id === 'ink' ? 3.4 : 1.9), color, 0.95, dir);
                    if (id === 'ink') {
                        // Thrown satellites, so a crowd dying leaves a mural rather than a row of dots.
                        for (let i = 0; i < 4; i++) {
                            const a = (dir ? Math.atan2(dir.y, dir.x) : Math.random() * 6.28) + (Math.random() - 0.5) * 1.9;
                            const d = size * (3 + Math.random() * 5);
                            lit.stamp(x + Math.cos(a) * d, y + Math.sin(a) * d, size * (0.7 + Math.random()), i % 2 ? color : shade(color, 1.3), 0.9, { x: Math.cos(a), y: Math.sin(a) });
                        }
                    }
                    lit.stamp(x, y, size * (id === 'ink' ? 1.9 : 1.1), shade(color, 1.25), 0.9);
                    if (id === 'ink') lit.flash(x, y, color, 260, 1.4, 0.5);
                }
                return;
            }
            if (kind === 'hit') {
                if (id === 'light') lit.flash(x, y, 0xffffff, 190, 1.3, 0.18);
                else if (id === 'ink' || Math.random() < 0.4) {
                    const at = ahead(size * 1.4);
                    lit.stamp(at.x, at.y, size * (id === 'ink' ? 1.3 : 0.7), color, 0.8, dir);
                }
                return;
            }
            if (kind === 'hurt') {
                lit.flash(x, y, color, 360, 2.4, 0.35);
                if (id !== 'light') lit.stamp(x, y, 34, 0xff2b45, 0.8);
                return;
            }
            if (id !== 'ink') return;
            if (kind === 'swing') {
                // The hammer drags a brushstroke through its whole arc.
                for (let i = 0; i < 9; i++) {
                    const a = (i / 9) * Math.PI * 2 + Math.random() * 0.3;
                    lit.stamp(x + Math.cos(a) * size * 0.8, y + Math.sin(a) * size * 0.8, 15, essence, 0.32, { x: -Math.sin(a), y: Math.cos(a) });
                }
            } else {
                lit.stamp(x, y, size, essence, 0.28, dir);
            }
        },

        update(frame) {
            time += frame.dt;
            stepDying(frame.dt);
            for (const g of gems) {
                g.mesh.pose.yaw = time * 1.8 + g.phase;
                g.mesh.pose.z = 22 + Math.sin(time * 2.6 + g.phase) * 4;
                g.mesh.sync();
            }
            for (const s of statics) s.sync();

            const { hero } = frame;
            // Footprints of ink.
            stepTimer -= frame.dt;
            const moved = Math.hypot(hero.x - last.x, hero.y - last.y);
            if (id === 'ink' && stepTimer <= 0 && moved > 26) {
                lit.stamp(hero.x, hero.y, 9, essence, 0.26, { x: (hero.x - last.x) / moved, y: (hero.y - last.y) / moved });
                last.x = hero.x;
                last.y = hero.y;
                stepTimer = 0.09;
            }

            const flicker = 1 + Math.sin(time * 11) * 0.035 + Math.sin(time * 27.3) * 0.03 + Math.sin(time * 5.1) * 0.04;
            const glows: LightSource[] = [...frame.glows];
            let key: LightSource;
            const occluders = [...frame.occluders];
            if (id === 'tabletop') {
                key = { x: CANDLE[0] + Math.sin(time * 9) * 5, y: CANDLE[1] + Math.cos(time * 7) * 5, z: CANDLE[2] + 20, color: 0xffc27a, radius: 3300, power: 1.75 * flicker };
                if (hero.visible) occluders.unshift({ x: hero.x, y: hero.y, radius: 13, height: 50 });
                glows.unshift({ x: hero.x + 60, y: hero.y + 60, z: 240, color: 0x9db4ff, radius: 620, power: 0.32 }); // cool fill so faces toward camera read
            } else if (id === 'ink') {
                key = { x: hero.x - 260, y: hero.y - 700, z: 760, color: 0xa9b6ff, radius: 2600, power: 1.0 };
                if (hero.visible) {
                    occluders.unshift({ x: hero.x, y: hero.y, radius: 13, height: 50 });
                    glows.unshift({ x: hero.x, y: hero.y, z: 95, color: essence, radius: 380, power: 0.85 });
                }
            } else {
                key = { x: hero.x, y: hero.y, z: 118 + hero.z, color: essence, radius: 660, power: hero.visible ? 1.9 * flicker : 0 };
                if (hero.visible) {
                    motes.forEach((color, i) => {
                        const o = orbit(i);
                        glows.unshift({ x: hero.x + o.x * 2.4, y: hero.y + o.y * 2.4, z: 60, color, radius: 330, power: 1.1 });
                    });
                }
                glows.push({ x: 750, y: 750, z: 900, color: 0x3a4a78, radius: 2200, power: 0.16 }); // faint sky, so the hall has edges
            }
            lit.update(frame.dt, { cam: frame.camera, hero, key, lights: glows, occluders, pits: frame.pits, pitOpen: frame.pitOpen });
        },

        destroy() {
            for (const d of dying) if (!d.root.destroyed) d.root.destroy({ children: true });
            lit.destroy();
            for (const g of owned) g.destroy(true);
        },
    };
}
