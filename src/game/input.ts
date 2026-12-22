/**
 * Shared input for hub + dungeon. Movement: WASD/arrows, or hold anywhere and
 * walk toward the pointer (no drag origin). Actions (dash, slam, interact)
 * come from keys, right-click, or on-screen buttons, and are BUFFERED briefly
 * so a press that lands a few frames early — mid-swing, during hitstop —
 * still counts instead of being eaten.
 */
import type { Application, FederatedPointerEvent } from 'pixi.js';
import type { Camera } from './camera.ts';
import { screenDirToWorld, type Vec } from './view/iso.ts';

const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);

export type Action = 'dash' | 'slam' | 'interact';
const ACTION_KEYS: Record<string, Action> = { ' ': 'dash', shift: 'dash', q: 'slam', e: 'interact' };
const BUFFER_MS = 160;

const pressedAt = new Map<Action, number>();

/** Trigger an action from anywhere (HUD touch buttons use this). */
export function pressAction(action: Action): void {
    pressedAt.set(action, performance.now());
}

/** True once per press, if it happened within the buffer window. */
export function consumeAction(action: Action): boolean {
    const at = pressedAt.get(action);
    if (at === undefined) return false;
    pressedAt.delete(action);
    return performance.now() - at <= BUFFER_MS;
}

/** Like consumeAction, but leaves the press buffered so a not-yet-ready ability can still pick it up. */
export function peekAction(action: Action): boolean {
    const at = pressedAt.get(action);
    return at !== undefined && performance.now() - at <= BUFFER_MS;
}

export interface InputTracker {
    /** Unit direction on the ground plane, or {0,0}. Pointer-hold wins over keys. */
    moveDir(from: Vec, camera: Camera): Vec;
    destroy(): void;
}

const POINTER_DEADZONE = 14; // world units

export function createInputTracker(app: Application): InputTracker {
    const keys = new Set<string>();
    let pointerId: number | null = null;
    let px = 0;
    let py = 0;
    pressedAt.clear();

    const isTypingTarget = (target: EventTarget | null) =>
        target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

    const onKeyDown = (e: KeyboardEvent) => {
        if (isTypingTarget(e.target)) return;
        const key = e.key.toLowerCase();
        const action = ACTION_KEYS[key];
        // preventDefault also stops Space from "clicking" whichever HUD button was used last.
        if (MOVE_KEYS.has(key) || key === ' ') e.preventDefault();
        if (action && !e.repeat) pressAction(action);
        keys.add(key);
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const release = () => {
        // Alt-tabbing mid-run must not leave you walking forever.
        keys.clear();
        pointerId = null;
    };
    const onContextMenu = (e: Event) => e.preventDefault();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', release);
    app.canvas.addEventListener('contextmenu', onContextMenu);

    app.stage.eventMode = 'static';
    app.stage.hitArea = app.screen;
    const onPointerDown = (e: FederatedPointerEvent) => {
        if (e.button === 2) {
            pressAction('slam');
            return;
        }
        if (pointerId !== null) return; // second finger: keep steering with the first
        pointerId = e.pointerId;
        px = e.global.x;
        py = e.global.y;
    };
    const onPointerMove = (e: FederatedPointerEvent) => {
        if (e.pointerId !== pointerId) return;
        px = e.global.x;
        py = e.global.y;
    };
    // Window-level so releasing over the HUD, a panel, or outside the page still counts.
    const onPointerUp = (e: PointerEvent) => {
        if (e.pointerId === pointerId && e.button !== 2) pointerId = null;
    };
    app.stage.on('pointerdown', onPointerDown);
    app.stage.on('globalpointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return {
        moveDir(from, camera) {
            if (pointerId !== null) {
                const t = camera.screenToWorld(px, py);
                const dx = t.x - from.x;
                const dy = t.y - from.y;
                const d = Math.hypot(dx, dy);
                return d < POINTER_DEADZONE ? { x: 0, y: 0 } : { x: dx / d, y: dy / d };
            }
            const held = (a: string, b: string) => (keys.has(a) || keys.has(b) ? 1 : 0);
            return screenDirToWorld(held('d', 'arrowright') - held('a', 'arrowleft'), held('s', 'arrowdown') - held('w', 'arrowup'));
        },
        destroy() {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            window.removeEventListener('blur', release);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('pointercancel', onPointerUp);
            app.canvas?.removeEventListener('contextmenu', onContextMenu);
            app.stage.off('pointerdown', onPointerDown);
            app.stage.off('globalpointermove', onPointerMove);
        },
    };
}
