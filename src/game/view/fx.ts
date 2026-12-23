/**
 * Combat feedback, independent of the art direction: sparks, debris, ground
 * rings, attack telegraphs and damage numbers. Everything is driven by the
 * scene's tick (no private tickers) and hot-path objects are pooled, because
 * a good run puts hundreds of these on screen at once.
 *
 * Runs on REAL time, so debris keeps flying through hitstop — that contrast
 * is most of what makes a freeze-frame read as impact rather than lag.
 */
import { BitmapText, Container, Graphics, GraphicsContext } from 'pixi.js';
import { project, type Vec } from './iso.ts';
import type { Look } from './look.ts';

interface Particle {
    g: Graphics;
    x: number; y: number; z: number;
    vx: number; vy: number; vz: number;
    life: number; max: number; size: number;
    live: boolean;
}
interface Ring {
    g: Graphics;
    from: number; to: number;
    life: number; max: number;
    alpha: number;
}
interface NumberFx {
    t: BitmapText;
    x: number; y: number;
    vx: number;
    life: number; max: number; scale: number;
    live: boolean;
}

/** A pending attack, drawn on the floor. Fill reaches the outline exactly when it lands. */
export interface Telegraph {
    set(progress: number): void;
    /** Re-aim (line) or move (circle) while still winding up. */
    place(x: number, y: number, angle?: number): void;
    destroy(): void;
}

const MAX_PARTICLES = 320;
const MAX_NUMBERS = 70;

export interface Fx {
    burst(x: number, y: number, z: number, color: number, count: number, power: number, dir?: Vec): void;
    ring(x: number, y: number, radius: number, color: number, life: number, opts?: { from?: number; fill?: boolean; alpha?: number }): void;
    number(x: number, y: number, text: string, color: number, scale?: number): void;
    telegraphCircle(x: number, y: number, radius: number): Telegraph;
    telegraphLine(x: number, y: number, angle: number, length: number, width: number): Telegraph;
    /** Adopt another look's sparks and lettering; everything in flight carries on. */
    setLook(look: Look): void;
    update(dt: number): void;
    destroy(): void;
}

/**
 * @param ground container using GROUND_MATRIX (children in world units)
 * @param air container in projected space, above the actors
 */
export function createFx(look: Look, ground: Container, air: Container): Fx {
    const sparkShapes = {
        drop: new GraphicsContext().circle(0, 0, 0.55).fill(0xffffff),
        shard: new GraphicsContext().poly([-0.9, 0, 0, -0.28, 0.9, 0, 0, 0.28]).fill(0xffffff),
        chip: new GraphicsContext().rect(-0.5, -0.5, 1, 1).fill(0xffffff),
    };
    const disc = new GraphicsContext().circle(0, 0, 100).fill(0xffffff);
    const hoop = new GraphicsContext().circle(0, 0, 100).stroke({ width: 7, color: 0xffffff });
    const bar = new GraphicsContext().rect(0, -0.5, 1, 1).fill(0xffffff);

    const particleLayer = new Container();
    const numberLayer = new Container();
    air.addChild(particleLayer, numberLayer);

    const particles: Particle[] = [];
    const numbers: NumberFx[] = [];
    let nextParticle = 0;
    let nextNumber = 0;
    let rings: Ring[] = [];

    function takeParticle(): Particle {
        if (particles.length < MAX_PARTICLES) {
            const g = new Graphics(sparkShapes[look.sparks.shape]);
            if (look.sparks.additive) g.blendMode = 'add';
            particleLayer.addChild(g);
            const p: Particle = { g, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, live: false };
            particles.push(p);
            return p;
        }
        // Pool exhausted: recycle the oldest.
        nextParticle = (nextParticle + 1) % MAX_PARTICLES;
        return particles[nextParticle];
    }

    return {
        burst(x, y, z, color, count, power, dir) {
            const idle = particles.filter((p) => !p.live);
            for (let i = 0; i < count; i++) {
                const p = idle.pop() ?? takeParticle();
                const a = dir ? Math.atan2(dir.y, dir.x) + (Math.random() - 0.5) * 1.5 : Math.random() * Math.PI * 2;
                const v = power * (0.35 + Math.random() * 0.85);
                Object.assign(p, {
                    x, y, z,
                    vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: power * (0.3 + Math.random() * 0.7),
                    life: 0.28 + Math.random() * 0.4, size: 4 + Math.random() * 6, live: true,
                });
                p.max = p.life;
                p.g.tint = color;
                p.g.visible = true;
                p.g.rotation = Math.random() * 3;
            }
        },
        ring(x, y, radius, color, life, opts = {}) {
            const g = new Graphics(opts.fill ? disc : hoop);
            g.tint = color;
            g.position.set(x, y);
            const from = opts.from ?? radius * 0.35;
            g.scale.set(from / 100);
            g.alpha = opts.alpha ?? 0.8;
            ground.addChild(g);
            rings.push({ g, from, to: radius, life, max: life, alpha: opts.alpha ?? 0.8 });
        },
        number(x, y, text, color, scale = 1) {
            let n = numbers.find((c) => !c.live);
            if (!n && numbers.length < MAX_NUMBERS) {
                const t = new BitmapText({ text, style: { fontFamily: look.fontFamily, fontSize: 26, fontWeight: '900', fill: 0xffffff, stroke: { color: 0x000000, width: 5 } } });
                t.anchor.set(0.5);
                numberLayer.addChild(t);
                n = { t, x: 0, y: 0, vx: 0, life: 0, max: 1, scale: 1, live: false };
                numbers.push(n);
            }
            if (!n) {
                nextNumber = (nextNumber + 1) % MAX_NUMBERS;
                n = numbers[nextNumber];
            }
            const p = project(x, y);
            n.t.text = text;
            n.t.tint = color;
            n.t.visible = true;
            Object.assign(n, { x: p.x + (Math.random() - 0.5) * 26, y: p.y - 46, vx: (Math.random() - 0.5) * 50, life: 0.65, max: 0.65, scale, live: true });
        },
        telegraphCircle(x, y, radius) {
            const root = new Container();
            // Dark backing: a warning must read on any floor, including one painted red.
            const shade = new Graphics(disc);
            shade.tint = 0x000000;
            shade.alpha = 0.5;
            shade.scale.set(radius / 100);
            const edge = new Graphics(hoop);
            const fill = new Graphics(disc);
            edge.tint = fill.tint = look.danger;
            edge.scale.set(radius / 100);
            fill.alpha = 0.42;
            root.position.set(x, y);
            root.addChild(shade, fill, edge);
            ground.addChild(root);
            return {
                set(p) {
                    fill.scale.set((radius / 100) * Math.max(0.01, p));
                    edge.alpha = 0.45 + p * 0.55;
                },
                place: (nx, ny) => root.position.set(nx, ny),
                destroy: () => root.destroy({ children: true }),
            };
        },
        telegraphLine(x, y, angle, length, width) {
            const root = new Container();
            const shade = new Graphics(bar);
            shade.tint = 0x000000;
            shade.alpha = 0.5;
            shade.scale.set(length, width);
            const back = new Graphics(bar);
            const fill = new Graphics(bar);
            back.tint = fill.tint = look.danger;
            back.scale.set(length, width);
            back.alpha = 0.22;
            fill.alpha = 0.55;
            root.position.set(x, y);
            root.rotation = angle;
            root.addChild(shade, back, fill);
            ground.addChild(root);
            return {
                set: (p) => fill.scale.set(Math.max(0.01, length * p), width),
                place(nx, ny, a) {
                    root.position.set(nx, ny);
                    if (a !== undefined) root.rotation = a;
                },
                destroy: () => root.destroy({ children: true }),
            };
        },
        update(dt) {
            for (const p of particles) {
                if (!p.live) continue;
                p.life -= dt;
                if (p.life <= 0) {
                    p.live = false;
                    p.g.visible = false;
                    continue;
                }
                p.vz -= 900 * dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.z += p.vz * dt;
                if (p.z < 0) {
                    p.z = 0;
                    p.vz *= -0.4;
                    p.vx *= 0.6;
                    p.vy *= 0.6;
                }
                const s = project(p.x, p.y, p.z);
                p.g.position.set(s.x, s.y);
                p.g.scale.set(p.size * (p.life / p.max));
            }
            rings = rings.filter((r) => {
                r.life -= dt;
                if (r.life <= 0) {
                    r.g.destroy();
                    return false;
                }
                const k = 1 - r.life / r.max;
                const ease = 1 - Math.pow(1 - k, 3);
                r.g.scale.set((r.from + (r.to - r.from) * ease) / 100);
                r.g.alpha = r.alpha * (1 - k);
                return true;
            });
            for (const n of numbers) {
                if (!n.live) continue;
                n.life -= dt;
                if (n.life <= 0) {
                    n.live = false;
                    n.t.visible = false;
                    continue;
                }
                const k = 1 - n.life / n.max;
                n.x += n.vx * dt;
                n.t.position.set(n.x, n.y - 44 * (1 - Math.pow(1 - k, 2)));
                n.t.scale.set(n.scale * (k < 0.18 ? 1.5 - (k / 0.18) * 0.5 : 1));
                n.t.alpha = Math.min(1, (n.life / n.max) * 2.2);
            }
        },
        setLook(next) {
            look = next;
            for (const p of particles) {
                p.g.context = sparkShapes[look.sparks.shape];
                p.g.blendMode = look.sparks.additive ? 'add' : 'normal';
            }
            for (const n of numbers) n.t.destroy();
            numbers.length = 0;
            nextNumber = 0;
        },
        destroy() {
            particleLayer.destroy({ children: true });
            numberLayer.destroy({ children: true });
            for (const r of rings) r.g.destroy();
            rings = [];
            for (const c of [...Object.values(sparkShapes), disc, hoop, bar]) c.destroy();
        },
    };
}
