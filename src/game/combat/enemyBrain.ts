/**
 * Enemy behavior: approach → wind up (telegraphed) → act → recover.
 *
 * Two rules keep a crowd readable instead of unfair:
 *  - every attack's telegraph IS its hitbox, and aim locks before it lands;
 *  - the scene hands out a limited number of attack slots, so the rest of
 *    the swarm presses in without all swinging on the same frame.
 *
 * The brain decides; the scene (BrainWorld) executes. It never touches
 * player state, damage math or rendering directly.
 */
import { ARENA_SIZE } from './arena.ts';
import type { AttackDef, EnemyDef } from '../data/types.ts';
import type { Telegraph } from '../view/fx.ts';
import type { Vec } from '../view/iso.ts';

export interface BrainBody extends Vec {
    def: EnemyDef;
    facing: Vec;
    /** 0..1, for the view's anticipation pose. */
    windup: number;
    /** 0..1 fraction of top speed this frame, for the view's walk cycle. */
    moving: number;
}

export interface BrainWorld {
    player: Vec;
    /** Player velocity in units/sec, for leading lobs. */
    playerVel: Vec;
    /** Ask for permission to start an attack. */
    claimSlot(): boolean;
    telegraphCircle(x: number, y: number, radius: number): Telegraph;
    telegraphLine(x: number, y: number, angle: number, length: number, width: number): Telegraph;
    /** The area lands now. */
    hitCircle(from: BrainBody, x: number, y: number, radius: number, damageMult: number): void;
    /** Body contact while charging. Returns true if it connected (one hit per charge). */
    hitBody(from: BrainBody, reach: number, damageMult: number): boolean;
    shoot(from: BrainBody, angle: number, speed: number, damageMult: number): void;
    summon(from: BrainBody, defId: string, count: number): void;
}

type Phase = 'approach' | 'windup' | 'charge' | 'recover';

export interface Brain {
    update(dt: number, speed: number, world: BrainWorld): void;
    /** Interrupt whatever it was doing (stun, slam). */
    cancel(recover: number): void;
    isAttacking(): boolean;
    /** Mid-rush: committed to a line and not looking where it's going. */
    isCharging(): boolean;
    destroy(): void;
}

/** Final part of a windup where aim is frozen — the player's window to step out. */
const AIM_LOCK = 0.35;

const onSlab = (v: number) => Math.min(Math.max(v, 60), ARENA_SIZE - 60);

export function createBrain(body: BrainBody): Brain {
    let phase: Phase = 'approach';
    let timer = 0.3 + Math.random() * 0.7;
    let attackIndex = 0;
    let attack: AttackDef = body.def.attacks[0];
    let marks: { t: Telegraph; x: number; y: number }[] = [];
    let angle = 0;
    let travelled = 0;
    let landed = false;
    const strafe = Math.random() < 0.5 ? 1 : -1;

    const clearMarks = () => {
        for (const m of marks) m.t.destroy();
        marks = [];
    };
    const rest = (seconds: number) => {
        clearMarks();
        phase = 'recover';
        timer = seconds;
        body.windup = 0;
    };

    function begin(world: BrainWorld) {
        phase = 'windup';
        timer = attack.windup;
        const { player } = world;
        angle = Math.atan2(player.y - body.y, player.x - body.x);
        if (attack.kind === 'strike') {
            // Reach toward the player, but never so far that hugging the enemy is safe.
            const reach = attack.radius * 0.45;
            const x = body.x + Math.cos(angle) * reach;
            const y = body.y + Math.sin(angle) * reach;
            marks.push({ t: world.telegraphCircle(x, y, attack.radius), x, y });
        } else if (attack.kind === 'charge') {
            marks.push({ t: world.telegraphLine(body.x, body.y, angle, attack.length, attack.width), x: body.x, y: body.y });
        } else if (attack.kind === 'lob') {
            const count = attack.count ?? 1;
            for (let i = 0; i < count; i++) {
                // The first leads your movement; the rest scatter to cut off exits.
                const scatter = i === 0 ? 0 : 120 + Math.random() * 170;
                const a = (i / count) * Math.PI * 2 + Math.random();
                const x = onSlab(player.x + world.playerVel.x * 0.35 + Math.cos(a) * scatter);
                const y = onSlab(player.y + world.playerVel.y * 0.35 + Math.sin(a) * scatter);
                marks.push({ t: world.telegraphCircle(x, y, attack.radius), x, y });
            }
        }
    }

    function release(world: BrainWorld) {
        switch (attack.kind) {
            case 'strike':
            case 'lob':
                for (const m of marks) world.hitCircle(body, m.x, m.y, attack.radius, attack.damageMult);
                rest(attack.recover);
                break;
            case 'charge':
                clearMarks();
                phase = 'charge';
                travelled = 0;
                landed = false;
                body.windup = 0;
                break;
            case 'volley':
                for (let i = 0; i < attack.count; i++) {
                    const full = attack.spread >= Math.PI * 2 - 0.01;
                    const k = full ? i / attack.count : attack.count > 1 ? i / (attack.count - 1) - 0.5 : 0;
                    world.shoot(body, angle + k * attack.spread, attack.speed, attack.damageMult);
                }
                rest(attack.recover);
                break;
            case 'summon':
                world.summon(body, attack.defId, attack.count);
                rest(attack.recover);
                break;
        }
        attackIndex = (attackIndex + 1) % body.def.attacks.length;
    }

    return {
        update(dt, speed, world) {
            const dx = world.player.x - body.x;
            const dy = world.player.y - body.y;
            const dist = Math.hypot(dx, dy) || 1;
            const to = { x: dx / dist, y: dy / dist };
            timer -= dt;
            body.moving = 0;

            if (phase === 'approach' || phase === 'recover') {
                body.facing = to;
                if (phase === 'recover') {
                    if (timer <= 0) phase = 'approach';
                } else {
                    attack = body.def.attacks[attackIndex];
                    if (timer <= 0 && dist <= attack.range + body.def.radius && speed > 0 && world.claimSlot()) {
                        begin(world);
                        return;
                    }
                }
                const keep = body.def.keepDistance;
                let mx = to.x;
                let my = to.y;
                let k = phase === 'recover' ? 0.35 : 1;
                if (keep) {
                    // Drift sideways inside the comfort band, back off when crowded.
                    if (dist < keep * 0.7) { mx = -to.x; my = -to.y; }
                    else if (dist < keep * 1.15) { mx = -to.y * strafe; my = to.x * strafe; k *= 0.5; }
                } else if (dist < body.def.radius + 24) {
                    k = 0; // close enough; don't jitter against the player
                }
                body.x += mx * speed * k * dt;
                body.y += my * speed * k * dt;
                body.moving = speed > 0 ? k : 0;
                return;
            }

            if (phase === 'windup') {
                const p = 1 - Math.max(0, timer) / attack.windup;
                body.windup = Math.max(0.01, p);
                if (timer > attack.windup * AIM_LOCK && (attack.kind === 'charge' || attack.kind === 'volley')) angle = Math.atan2(dy, dx);
                body.facing = { x: Math.cos(angle), y: Math.sin(angle) };
                if (attack.kind === 'charge') marks[0]?.t.place(body.x, body.y, angle);
                for (const m of marks) m.t.set(Math.min(1, p));
                if (timer <= 0) release(world);
                return;
            }

            // charge
            if (attack.kind !== 'charge') return rest(0.3);
            const step = attack.speed * dt;
            body.x += Math.cos(angle) * step;
            body.y += Math.sin(angle) * step;
            body.moving = 1;
            travelled += step;
            if (!landed) landed = world.hitBody(body, attack.width / 2, attack.damageMult);
            if (travelled >= attack.length) rest(attack.recover);
        },
        cancel(recover) {
            if (phase !== 'approach') rest(recover);
            else timer = Math.max(timer, recover);
        },
        isCharging: () => phase === 'charge',
        isAttacking: () => phase === 'windup' || phase === 'charge',
        destroy: clearMarks,
    };
}
