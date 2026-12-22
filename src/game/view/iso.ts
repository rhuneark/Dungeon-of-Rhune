/**
 * The one place that knows the game is isometric. All simulation (movement,
 * ranges, collisions, AI) runs on a flat, square GROUND PLANE in world units;
 * this module maps that plane to the 2:1 dimetric view. Changing the camera
 * angle, or going top-down, means changing the two constants below.
 *
 *   world +x → screen down-right     world +y → screen down-left
 *   z (height above ground) → straight up
 */
import { Matrix } from 'pixi.js';

export interface Vec {
    x: number;
    y: number;
}

const KX = Math.SQRT1_2;
const KY = Math.SQRT1_2 / 2; // 2:1 — raise toward KX for a more top-down angle

export function project(x: number, y: number, z = 0): Vec {
    return { x: (x - y) * KX, y: (x + y) * KY - z };
}

export function unproject(sx: number, sy: number): Vec {
    const u = sx / KX;
    const v = sy / KY;
    return { x: (u + v) / 2, y: (v - u) / 2 };
}

/** Back-to-front draw order for anything standing on the ground. */
export function depthOf(x: number, y: number): number {
    return x + y;
}

/**
 * Transform for a container whose children are drawn in raw world
 * coordinates "painted on the floor" — circles come out as correct ellipses.
 */
export const GROUND_MATRIX = new Matrix(KX, KY, -KX, KY, 0, 0);

/** A screen-relative direction (keys, stick) as a unit vector on the ground plane. Diagonals follow the tile axes. */
export function screenDirToWorld(dx: number, dy: number): Vec {
    if (dx === 0 && dy === 0) return { x: 0, y: 0 };
    const x = dx + dy;
    const y = dy - dx;
    const len = Math.hypot(x, y);
    return { x: x / len, y: y / len };
}
