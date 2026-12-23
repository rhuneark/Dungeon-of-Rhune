/**
 * The dungeon floor as the simulation sees it: a square slab with round
 * columns standing on it and round pits sunk into it. Columns block bodies and
 * hostile projectiles (they are cover), but not the player's own shots —
 * auto-aim firing into a pillar would feel like a bug.
 */
import type { Vec } from '../view/iso.ts';

export const ARENA_SIZE = 1500;
const EDGE_MARGIN = 45;

export interface Column extends Vec {
    radius: number;
    /** A hole instead of a column: blocks walking, but not shots or dashes — and anything knocked in hard enough is gone. */
    pit?: boolean;
    /** A Pillar choice standing in the arena; drawn separately. */
    pillar?: boolean;
}

export interface ArenaLayout {
    size: number;
    columns: Column[];
}

export const ARENA_CENTER: Vec = { x: ARENA_SIZE / 2, y: ARENA_SIZE / 2 };

/** `keepClear` is where the player is standing, so a column never rises through them. */
export function rollColumns(isBoss: boolean, keepClear: Vec): Column[] {
    if (isBoss) {
        const d = 330;
        return [[-d, -d], [d, -d], [-d, d], [d, d]]
            .map(([dx, dy]) => ({ x: ARENA_CENTER.x + dx, y: ARENA_CENTER.y + dy, radius: 38 }))
            .filter((c) => Math.hypot(c.x - keepClear.x, c.y - keepClear.y) > 130);
    }
    const out: Column[] = [];
    const pits = 1 + Math.floor(Math.random() * 3);
    const wanted = pits + 3 + Math.floor(Math.random() * 3);
    for (let tries = 0; tries < 80 && out.length < wanted; tries++) {
        const pit = out.filter((o) => o.pit).length < pits;
        const c: Column = {
            x: 170 + Math.random() * (ARENA_SIZE - 340),
            y: 170 + Math.random() * (ARENA_SIZE - 340),
            radius: pit ? 62 + Math.random() * 24 : 28 + Math.random() * 20,
            pit,
        };
        const far = (p: Vec, d: number) => Math.hypot(p.x - c.x, p.y - c.y) > d;
        // The middle stays open: that's where the Pillar choice stands between floors.
        if (far(ARENA_CENTER, 270) && far(keepClear, 150) && out.every((o) => far(o, 230))) out.push(c);
    }
    return out;
}

/** Push a body out of round solids. Mutates it. */
export function pushOut(body: Vec, radius: number, columns: Column[]): void {
    for (const c of columns) {
        const dx = body.x - c.x;
        const dy = body.y - c.y;
        const min = radius + c.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 1;
        body.x = c.x + (dx / d) * min;
        body.y = c.y + (dy / d) * min;
    }
}

/** Keep a body out of the columns and on the slab. Mutates it. */
export function collide(body: Vec, radius: number, columns: Column[]): void {
    pushOut(body, radius, columns);
    const lo = EDGE_MARGIN;
    const hi = ARENA_SIZE - EDGE_MARGIN;
    body.x = Math.min(Math.max(body.x, lo), hi);
    body.y = Math.min(Math.max(body.y, lo), hi);
}

/** With `pad` (looking for standing room) pits count; without it (does this stop a shot?) they don't. */
export function insideColumn(p: Vec, columns: Column[], pad = 0): boolean {
    return columns.some((c) => (!c.pit || pad > 0) && Math.hypot(p.x - c.x, p.y - c.y) < c.radius + pad);
}

export function outsideArena(p: Vec): boolean {
    return p.x < 0 || p.y < 0 || p.x > ARENA_SIZE || p.y > ARENA_SIZE;
}

/** A free spot at least `minDist` from `from` — used for enemy arrivals. */
export function randomSpot(from: Vec, minDist: number, maxDist: number, columns: Column[]): Vec {
    let best: Vec = { ...ARENA_CENTER };
    for (let i = 0; i < 24; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = minDist + Math.random() * (maxDist - minDist);
        const p = { x: from.x + Math.cos(a) * d, y: from.y + Math.sin(a) * d };
        const pad = EDGE_MARGIN + 20;
        if (p.x < pad || p.y < pad || p.x > ARENA_SIZE - pad || p.y > ARENA_SIZE - pad) continue;
        best = p;
        if (!insideColumn(p, columns, 40)) return p;
    }
    return best;
}
