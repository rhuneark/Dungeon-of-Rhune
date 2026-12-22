/**
 * THE ART SEAM. Everything the player sees in the world comes through this
 * interface; scenes, combat and AI never draw anything themselves. A new art
 * direction (sprites, 3D renders, shaders, something procedural) is a new
 * file implementing `Look`, plus the one line at the bottom of this one.
 *
 * Contract: views are handed world-space state each frame and own how it's
 * presented. They return plain Pixi containers; the scene owns position and
 * depth order.
 */
import type { Container } from 'pixi.js';
import type { ArenaLayout } from '../combat/arena.ts';
import type { EnemyDef } from '../data/types.ts';
import type { Vec } from './iso.ts';
import { createBlockoutLook } from './blockoutLook.ts';

/** Per-frame state for anything that walks. */
export interface ActorPose {
    /** Unit facing on the ground plane. */
    facing: Vec;
    /** 0..1 how fast it's moving relative to its own top speed. */
    moving: number;
    /** 0..1 attack anticipation; 0 when not winding up. */
    windup: number;
    /** 0..1 remaining health. */
    hp: number;
    /** Status tint (0xffffff = none). */
    tint: number;
    /** Height above ground. */
    z: number;
}

export interface ActorView {
    root: Container;
    update(pose: ActorPose, dt: number): void;
    /** Took a hit: flash + squash. strength 0..1. */
    hit(strength: number): void;
    destroy(): void;
}

export interface HeroView extends ActorView {
    /** Play a full weapon swing lasting `seconds`. */
    swing(seconds: number): void;
    /** Raise the weapon for the slam (0 = rest, 1 = fully raised). */
    setSlam(raise: number): void;
}

export interface PropView {
    root: Container;
    /** 0..1 how far it has risen out of the floor. */
    setRise(amount: number): void;
    setHighlight(on: boolean): void;
}

export type StationKind = 'pillars' | 'dungeon' | 'chest' | 'portal' | 'blacksmith' | 'merchant' | 'questboard';

export interface Look {
    /** Color behind the floor. */
    background: number;
    /** Text drawn in the world (damage numbers, labels). */
    fontFamily: string;
    /** Telegraph color — must be reserved for "this will hurt you". */
    danger: number;

    /** Floors are returned in projected space: add at 0,0 of the world container. */
    arenaFloor(layout: ArenaLayout, accent: number): Container;
    hubFloor(radius: number, center: Vec): Container;

    hero(): HeroView;
    enemy(def: EnemyDef, isBoss: boolean): ActorView;
    column(radius: number): PropView;
    pillar(color: number, risky: boolean): PropView;
    station(kind: StationKind, color: number): PropView;
    /** rank 0 (common) .. 4 (legendary). */
    loot(color: number, rank: number): Container;
    projectile(color: number, hostile: boolean): Container;
    destroy(): void;
}

/** The active look. Swap the art direction here. */
export function createLook(): Look {
    return createBlockoutLook();
}
