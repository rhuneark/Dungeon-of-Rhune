/**
 * Isometric follow-camera. Drives one "world" container (scale = zoom,
 * position = pan) inside stage.root, so stage.ts's device-fit scale stays
 * untouched. Also owns the two camera-level feel effects: shake (trauma
 * model — small hits barely register, stacked hits build up) and punch (a
 * brief zoom kick).
 */
import type { Container } from 'pixi.js';
import type { Stage } from './stage.ts';
import { project, unproject, type Vec } from './view/iso.ts';

export interface CameraOptions {
    zoom: number;
    /** World point the view leans toward, so the arena stays framed near its edges. */
    anchor: Vec;
    /** 0 = locked to the target, 1 = locked to the anchor. */
    anchorPull: number;
}

export interface Camera {
    /** Move toward a world-space target. Call once per frame with REAL (unscaled) time. */
    update(targetX: number, targetY: number, dt: number): void;
    /** Jump straight to a target, e.g. on scene start. */
    snap(targetX: number, targetY: number): void;
    /** 0..1 — added to the current trauma. */
    shake(amount: number): void;
    /** Zoom kick, e.g. 0.04 = 4% closer for an instant. */
    punch(amount: number): void;
    /** What the view is centered on, in projected space. */
    center(): Vec;
    /** Screen (CSS px) → ground-plane point under it. */
    screenToWorld(px: number, py: number): Vec;
    destroy(): void;
}

const FOLLOW_RATE = 7;
const MAX_SHAKE_PX = 26;

export function createCamera(stage: Stage, world: Container, opts: CameraOptions): Camera {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let cam = project(opts.anchor.x, opts.anchor.y);
    let trauma = 0;
    let kick = 0;
    let time = 0;

    const goal = (x: number, y: number) => {
        const k = opts.anchorPull;
        return project(x + (opts.anchor.x - x) * k, y + (opts.anchor.y - y) * k);
    };

    const apply = () => {
        const zoom = opts.zoom * (1 + kick);
        const s = trauma * trauma * MAX_SHAKE_PX;
        // Incommensurate sines: smooth, non-repeating, and framerate-independent.
        const ox = s * Math.sin(time * 61) * Math.cos(time * 23);
        const oy = s * Math.sin(time * 53 + 1.7) * Math.cos(time * 31);
        world.scale.set(zoom);
        world.position.set(stage.designWidth() / 2 - cam.x * zoom + ox, stage.height / 2 - cam.y * zoom + oy);
    };

    apply();
    const offResize = stage.onResize(apply);

    return {
        update(targetX, targetY, dt) {
            const g = goal(targetX, targetY);
            const f = 1 - Math.exp(-FOLLOW_RATE * dt);
            cam = { x: cam.x + (g.x - cam.x) * f, y: cam.y + (g.y - cam.y) * f };
            time += dt;
            trauma = Math.max(0, trauma - dt * 1.9);
            kick *= Math.exp(-9 * dt);
            apply();
        },
        snap(targetX, targetY) {
            cam = goal(targetX, targetY);
            apply();
        },
        shake(amount) {
            if (!reducedMotion) trauma = Math.min(1, trauma + amount);
        },
        punch(amount) {
            if (!reducedMotion) kick = Math.max(kick, amount);
        },
        center: () => cam,
        screenToWorld(px, py) {
            const s = stage.scale();
            return unproject((px / s - world.position.x) / world.scale.x, (py / s - world.position.y) / world.scale.y);
        },
        destroy() {
            offResize();
        },
    };
}
