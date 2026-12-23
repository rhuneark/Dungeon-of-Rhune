/**
 * THE ART SEAM. Everything the player sees in the world comes through this
 * interface; scenes, combat and AI never draw anything themselves. A new art
 * direction is a new implementation of `Look` plus an entry in LOOKS.
 *
 * Contract: views get world-space state each frame and own how it's
 * presented. They return plain Pixi containers; the scene owns position and
 * depth order. Looks may be swapped mid-run, so nothing here may hold
 * gameplay state.
 */
import type { Container, Renderer } from 'pixi.js';
import type { EnemyDef, Element } from '../data/types.ts';
import type { Vec } from './iso.ts';
import { createLitLook } from './lit/litLook.ts';

export type LookId = 'ink' | 'tabletop' | 'light';

export const LOOKS: { id: LookId; name: string; pitch: string }[] = [
    { id: 'ink', name: 'Living Ink', pitch: 'Every fight paints the room.' },
    { id: 'tabletop', name: 'Haunted Tabletop', pitch: 'A game board, one candle, and pieces that move.' },
    { id: 'light', name: 'Carved from Light', pitch: 'Your build is the only light source.' },
];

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
    /** Killed. The view takes over its own root, plays its exit, and cleans up. `fell` = into a pit. */
    die(away: Vec, fell: boolean): void;
}

export interface HeroView extends ActorView {
    /** Play a full weapon swing lasting `seconds`. */
    swing(seconds: number): void;
    /** Raise the weapon for the slam (0 = rest, 1 = fully raised). */
    setSlam(raise: number): void;
}

export interface PropView {
    root: Container;
    /** How tall it stands, for shadow casting. */
    height: number;
    /** 0..1 how far it has risen out of the floor. */
    setRise(amount: number): void;
    setHighlight(on: boolean): void;
}

export type StationKind = 'pillars' | 'dungeon' | 'chest' | 'portal' | 'blacksmith' | 'merchant' | 'questboard';

/** Moments a look may react to. All are cosmetic. */
export type Mark = 'hit' | 'death' | 'hurt' | 'slam' | 'swing' | 'step' | 'trail';

/** What the player's build is made of, for looks that wear it. */
export interface Essence {
    colors: number[];
    elements: Element[];
}

export interface GlowPoint extends Vec {
    z: number;
    color: number;
    radius: number;
    power: number;
}

export interface LookFrame {
    /** Real seconds since last frame. */
    dt: number;
    /** Camera center in projected space. */
    camera: Vec;
    hero: Vec & { z: number; visible: boolean };
    glows: GlowPoint[];
    occluders: { x: number; y: number; radius: number; height: number }[];
    pits: { x: number; y: number; radius: number }[];
    /** 0..1 how open the pits are. */
    pitOpen: number;
}

export interface Look {
    id: LookId;
    /** Color behind the world. */
    background: number;
    /** Text drawn in the world (damage numbers, labels). */
    fontFamily: string;
    /** Telegraph color — must be reserved for "this will hurt you". */
    danger: number;
    /** How generic sparks and debris are drawn. */
    sparks: { shape: 'chip' | 'drop' | 'shard'; additive: boolean };

    /** Floor plus everything around it, in projected space: add at 0,0 of the world container. */
    arenaFloor(size: number, accent: number): Container;
    hubFloor(radius: number, center: Vec): Container;

    hero(): HeroView;
    enemy(def: EnemyDef, isBoss: boolean): ActorView;
    column(radius: number): PropView;
    pillar(color: number, risky: boolean): PropView;
    station(kind: StationKind, color: number): PropView;
    /** rank 0 (common) .. 4 (legendary). */
    loot(color: number, rank: number): Container;
    projectile(color: number, hostile: boolean): Container;

    setEssence(essence: Essence): void;
    mark(kind: Mark, x: number, y: number, color: number, size: number, dir?: Vec): void;
    /** Once per frame, after views have been updated. */
    update(frame: LookFrame): void;
    destroy(): void;
}

export function createLook(id: LookId, renderer: Renderer): Look {
    return createLitLook(id, renderer);
}
