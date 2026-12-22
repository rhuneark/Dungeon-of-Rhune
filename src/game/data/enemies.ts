import type { EnemyDef } from './types.ts';

/**
 * "Nonsense monsters". Four roles that pull the player in different
 * directions at once: swarmers crowd you, darters punish standing still,
 * lobbers punish circling at range, and brutes own space you'd like to use.
 */
export const ENEMIES: EnemyDef[] = [
    {
        id: 'gribbling', name: 'Gribbling', hp: 21, damage: 4, speed: 135, radius: 15, color: 0xef4444, shape: 'stub', weight: 5, minFloor: 1,
        attacks: [{ kind: 'strike', range: 74, windup: 0.5, radius: 54, recover: 0.7, damageMult: 1 }],
    },
    {
        id: 'snarlpup', name: 'Snarlpup', hp: 13, damage: 3, speed: 175, radius: 12, color: 0xeab308, shape: 'wedge', weight: 3, minFloor: 2,
        attacks: [{ kind: 'charge', range: 210, windup: 0.55, length: 270, width: 34, speed: 820, recover: 0.95, damageMult: 1.3 }],
    },
    {
        id: 'wobbler', name: 'Wobbler', hp: 26, damage: 6, speed: 80, radius: 18, color: 0xf97316, shape: 'stack', weight: 2, minFloor: 3, keepDistance: 300,
        attacks: [{ kind: 'lob', range: 430, windup: 0.95, radius: 74, recover: 1.5, damageMult: 1 }],
    },
    {
        id: 'chomper', name: 'Chomper', hp: 70, damage: 9, speed: 62, radius: 28, color: 0x8b5cf6, shape: 'slab', weight: 1.4, minFloor: 4,
        attacks: [{ kind: 'strike', range: 100, windup: 0.95, radius: 112, recover: 1.2, damageMult: 1.3 }],
    },
];

export function pickEnemy(floor: number): EnemyDef {
    const pool = ENEMIES.filter((e) => e.minFloor <= floor);
    let roll = Math.random() * pool.reduce((sum, e) => sum + e.weight, 0);
    for (const e of pool) {
        roll -= e.weight;
        if (roll <= 0) return e;
    }
    return pool[0];
}

export function getEnemy(id: string): EnemyDef {
    return ENEMIES.find((e) => e.id === id) ?? ENEMIES[0];
}

/** One big, slow, dangerous thing instead of a wave — every 10th floor. */
export const BOSSES: EnemyDef[] = [
    {
        // Relentless: charges, then bites where you ended up.
        id: 'boss_maw', name: 'The Maw', hp: 520, damage: 14, speed: 105, radius: 46, color: 0xdc2626, shape: 'slab', weight: 1, minFloor: 1,
        attacks: [
            { kind: 'charge', range: 620, windup: 0.75, length: 640, width: 100, speed: 1050, recover: 0.5, damageMult: 1.3 },
            { kind: 'strike', range: 170, windup: 0.65, radius: 165, recover: 0.6, damageMult: 1.2 },
            { kind: 'charge', range: 620, windup: 0.5, length: 560, width: 100, speed: 1150, recover: 1.1, damageMult: 1.2 },
        ],
    },
    {
        // Zoning: fills the floor, uses the columns against you.
        id: 'boss_colossus', name: 'The Colossus', hp: 680, damage: 16, speed: 55, radius: 54, color: 0x7c3aed, shape: 'slab', weight: 1, minFloor: 1,
        attacks: [
            { kind: 'volley', range: 900, windup: 0.8, count: 18, spread: Math.PI * 2, speed: 260, recover: 0.5, damageMult: 0.7 },
            { kind: 'lob', range: 900, windup: 1, radius: 105, recover: 0.6, damageMult: 1, count: 5 },
            { kind: 'strike', range: 260, windup: 1.05, radius: 240, recover: 1.2, damageMult: 1.5 },
        ],
    },
    {
        // Attrition: buries you in bodies while sniping.
        id: 'boss_swarmqueen', name: 'The Swarm Queen', hp: 440, damage: 12, speed: 95, radius: 40, color: 0x16a34a, shape: 'slab', weight: 1, minFloor: 1, keepDistance: 330,
        attacks: [
            { kind: 'summon', range: 900, windup: 0.9, defId: 'snarlpup', count: 4, recover: 0.8, damageMult: 0 },
            { kind: 'volley', range: 900, windup: 0.6, count: 7, spread: 1.1, speed: 380, recover: 0.6, damageMult: 0.7 },
            { kind: 'lob', range: 900, windup: 0.85, radius: 85, recover: 0.8, damageMult: 0.9, count: 3 },
        ],
    },
];

export function pickBoss(): EnemyDef {
    return BOSSES[Math.floor(Math.random() * BOSSES.length)];
}
