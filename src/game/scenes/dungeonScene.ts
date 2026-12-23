/**
 * A dungeon run: endless floors of telegraphed combat. You move, dash and
 * slam; equipped gear swings and fires on its own whenever something is in
 * reach. Clear the floor → loot → pick a Pillar → next floor.
 *
 * Division of labor — this file owns rules and state only:
 *   combat/arena.ts       floor layout + collision
 *   combat/enemyBrain.ts  what enemies decide to do
 *   view/look.ts          what anything looks like (swappable)
 *   view/fx.ts, camera.ts sparks, telegraphs, numbers, shake
 *
 * Time runs on two clocks. REAL time drives camera and effects; SIM time
 * drives everything that can hurt or be hurt, and is what hitstop and
 * slow-motion bend. All of it hangs off app.ticker, so stopping the ticker
 * pauses the run completely.
 *
 * Damage is computed per-element (weapon element + flat elemental adds +
 * temporary boosts), each scaled by elementAmp Rhunes, then crit-multiplied.
 * Two proc systems layer on top at the same trigger points: Rhunes
 * (rhuneRuntime.ts) and item proc affixes (procAffixRuntime.ts).
 */
import { Circle, Container, Graphics, Text, type Application, type Ticker } from 'pixi.js';
import type { Stage, Scene } from '../stage.ts';
import type { Element, EnemyDef, ItemInstance, PartKind, ProcEffect, RhuneInstance, StatBlock, StatusType } from '../data/types.ts';
import { ELEMENT_COLOR, RARITY_ORDER } from '../data/types.ts';
import type { EquippedWeapon } from '../systems/inventory.ts';
import { getEnemy, pickBoss, pickEnemy } from '../data/enemies.ts';
import { getTier } from '../data/tiers.ts';
import { rollFloorLoot } from '../systems/itemGen.ts';
import { RARITIES } from '../data/rarity.ts';
import { itemDisplayName } from '../data/nameGen.ts';
import { getRhuneDef } from '../data/rhunes.ts';
import { PILLARS, type PillarDef } from '../data/pillars.ts';
import { ARENA_CENTER, ARENA_SIZE, collide, insideColumn, outsideArena, randomSpot, rollColumns, type Column } from '../combat/arena.ts';
import { createBrain, type Brain, type BrainBody, type BrainWorld } from '../combat/enemyBrain.ts';
import { createCamera } from '../camera.ts';
import { consumeAction, createInputTracker, peekAction } from '../input.ts';
import { createFx } from '../view/fx.ts';
import { depthOf, GROUND_MATRIX, project, type Vec } from '../view/iso.ts';
import { WORLD_LABEL } from '../view/lit/world.ts';
import { createLook, type ActorView, type GlowPoint, type LookId, type PropView } from '../view/look.ts';
import { buildEssence } from '../systems/essence.ts';
import {
    getAuraConfigs,
    getMoveTrailConfigs,
    makeElementAmplifier,
    rollOnHitStatuses,
    rollOnKillProcs,
    type AuraConfig,
    type MoveTrailConfig,
    type RhuneAmplifiers,
    type ResolvedRhune,
    type StatusApplication,
} from '../systems/rhuneRuntime.ts';
import { rollProcAffixes, scaleProcEffect, type ResolvedProcAffix } from '../systems/procAffixRuntime.ts';
import type { SkillTreeRuntime } from '../systems/skillTree.ts';

export interface DungeonRunState {
    floor: number;
    hp: number;
    maxHp: number;
    kills: number;
    killsNeeded: number;
    elapsedSeconds: number;
    totalKills: number;
    bossKills: number;
}

/** Ability readout for the HUD. Sent on change only — cooldown sweeps are CSS. */
export interface AbilityState {
    /** 0..100; the slam is ready at 100. */
    slam: number;
    dashes: number;
    dashMax: number;
    /** Seconds until the next dash charge returns. */
    dashCooldown: number;
}

export interface DungeonSceneOptions {
    /** Polled every frame: changing it restyles the run in place. */
    look(): LookId;
    tier: number;
    stats: Required<StatBlock>;
    weapons: EquippedWeapon[];
    rhunes: ResolvedRhune[];
    procAffixes: ResolvedProcAffix[];
    skillTree: SkillTreeRuntime;
    onHpChange(hp: number, maxHp: number): void;
    onHurt(): void;
    onAbilityChange(state: AbilityState): void;
    onFloorChange(floor: number, isBoss: boolean): void;
    onKillsChange(kills: number, needed: number): void;
    onBossHpChange(hp: number, maxHp: number, name: string): void;
    onFloorCleared(floor: number, loot: { items: ItemInstance[]; rhunes: RhuneInstance[]; parts: Partial<Record<PartKind, number>> }): void;
    onDeath(floorReached: number, elapsedSeconds: number, totalKills: number, bossKills: number): void;
    onCurrencyEarned(amount: number): void;
    onPillarChosen(pillar: PillarDef): void;
}

export interface DungeonScene extends Scene {
    getState(): DungeonRunState;
}

type DamageSource = 'weapon' | 'dot' | 'proc' | 'thorns';
type Weapon = Pick<EquippedWeapon, 'role' | 'element' | 'stats'>;

interface EnemyStatus {
    status: StatusType;
    magnitude: number;
    remaining: number;
    tickTimer: number;
}

interface EnemyEntity extends BrainBody {
    hp: number;
    maxHp: number;
    damage: number;
    speed: number;
    radius: number;
    view: ActorView;
    brain: Brain;
    world: BrainWorld;
    /** Knockback velocity; decays on its own. */
    kx: number;
    ky: number;
    /** 0..1 arrival pop. */
    appear: number;
    dead: boolean;
    statuses: EnemyStatus[];
    shockMult: number;
    isBoss: boolean;
}

/** A marked arrival point — the player sees it before anything steps out. */
interface Arrival extends Vec {
    def: EnemyDef;
    timer: number;
    isBoss: boolean;
}

interface Projectile extends Vec {
    vx: number;
    vy: number;
    damage: number;
    crit: boolean;
    g: Container;
    life: number;
    pierceRemaining: number;
    hitIds: Set<EnemyEntity>;
    source: DamageSource;
    splashRadius: number;
    element: Element;
    /** Whether Bonky-town's Wild Conversion fired for this specific shot — carries the element-status-rider through to the eventual damageEnemy() call. */
    wildConverted?: boolean;
}

interface EnemyBolt extends Vec {
    vx: number;
    vy: number;
    damageMult: number;
    from: EnemyEntity;
    life: number;
    g: Container;
}

interface LootOrb extends Vec {
    from: Vec;
    to: Vec;
    /** Negative while waiting its turn, then 0..1 along the pop arc. */
    flight: number;
    collecting: boolean;
    g: Container;
    label: Text;
    color: number;
    rank: number;
}

interface PillarPick extends Vec {
    def: PillarDef;
    view: PropView;
    label: Text;
    rise: number;
}

interface Hazard extends Vec {
    radius: number;
    status: StatusType;
    magnitude: number;
    statusDuration: number;
    lifetime: number;
    remaining: number;
    g: Graphics;
}

interface ElementBoost {
    element: Element;
    amount: number;
    remaining: number;
    duration: number;
}

const STATUS_TINT: Record<StatusType, number> = {
    burn: 0xf97316,
    poison: 0x4ade80,
    shock: 0xfacc15,
    slow: 0x67e8f9,
    stun: 0x9ca3af,
};
const STATUS_TINT_PRIORITY: StatusType[] = ['stun', 'burn', 'poison', 'shock', 'slow'];
const ON_MOVE_PROC_INTERVAL = 0.5;

/** Combat feel, in one place. Seconds and world units. */
const FEEL = {
    zoom: 1.52,
    playerRadius: 17,
    accel: 22, // how fast velocity reaches the stick, per second
    dash: { speed: 1080, time: 0.17, grace: 0.07, charges: 2, recharge: 1.5 },
    /** Dash through a landing hit: enemies slow, weapons refresh, slam charges. */
    perfect: { slow: 0.22, time: 1.1, slam: 25 },
    slam: { raise: 0.2, radius: 215, damageMult: 5, knock: 1050, stun: 0.9, perKill: 8, perHit: 1.2 },
    hitstop: { kill: 0.035, crit: 0.03, slam: 0.09, hurt: 0.07, bossKill: 0.22, spacing: 0.16 },
    rangedReach: 640,
    knockDecay: 9,
    /** Knocked faster than this, an enemy can't stop at the lip of a pit. */
    pitFallSpeed: 80,
    /** A weapon hit toward a pit whose lip is within `reach` is boosted to `push`: line them up, send them in. */
    pitShove: { reach: 55, push: 620 },
} as const;

/** Empty hands still fight — badly. */
const FISTS: Weapon = { role: 'melee', element: 'physical', stats: { damage: 4, aoeRadius: 30 } };

export function createDungeonScene(app: Application, stage: Stage, opts: DungeonSceneOptions): DungeonScene {
    const tierDef = getTier(opts.tier);
    let look = createLook(opts.look(), app.renderer);
    const pillarsTaken: PillarDef[] = [];
    const wearBuild = () => look.setEssence(buildEssence(opts.weapons, opts.rhunes, pillarsTaken));
    wearBuild();

    // floor < ground decals < sorted actors < sparks & numbers < labels
    const world = new Container();
    world.label = WORLD_LABEL;
    const ground = new Container();
    ground.setFromMatrix(GROUND_MATRIX);
    const hazardLayer = new Container();
    ground.addChild(hazardLayer);
    const actors = new Container();
    actors.sortableChildren = true;
    const air = new Container();
    const labels = new Container();
    const backdrop = new Graphics().rect(-6000, -6000, 12000, 12000).fill(0xffffff);
    backdrop.tint = look.background;
    let floorView = look.arenaFloor(ARENA_SIZE, tierDef.color);
    world.addChild(backdrop, floorView, ground, actors, air, labels);
    stage.root.addChild(world);

    const fx = createFx(look, ground, air);
    const input = createInputTracker(app);
    const camera = createCamera(stage, world, { zoom: FEEL.zoom, anchor: ARENA_CENTER, anchorPull: 0.22 });

    function place(node: Container, x: number, y: number, z = 0) {
        const p = project(x, y, z);
        node.position.set(p.x, p.y);
        node.zIndex = depthOf(x, y);
    }

    // Mutable copy of the player's gear-derived stats: Pillar picks (run-scoped,
    // never touch the save) add onto this directly for the rest of the run.
    const stats: Required<StatBlock> = { ...opts.stats };
    let pillarEnemyHpMult = 1;
    let pillarEnemyDamageMult = 1;
    let pillarEnemySpeedMult = 1;
    let pillarEnemySpawnMult = 1;

    // --- passive skill tree runtime (see data/skillTree.ts + systems/skillTree.ts) ---
    const skillTree = opts.skillTree;
    const sp = (key: string) => skillTree.special(key); // shorthand — most nodes are looked up once, up front, below

    // Glow Up: amplifies the Rhune system itself rather than adding new effects.
    const rhuneAmp: RhuneAmplifiers = {
        effectMult: 1 + (sp('rhuneEffectMult')?.amount ?? 0),
        chanceMult: 1 + (sp('rhuneProcChanceMult')?.amount ?? 0),
        durationMult: 1 + (sp('rhuneDurationMult')?.amount ?? 0),
    };
    const elementalDamageMult = 1 + (sp('elementalDamageMult')?.amount ?? 0);
    const kindling = sp('kindling');
    const deepAttunement = sp('deepAttunement');
    const elementalCascade = sp('elementalCascade'); // Chain Reaction mastery
    let elementalCascadeTimer = 0;

    // Hard Pass: order & retaliation.
    const measuredRecovery = sp('measuredRecovery');
    const retribution = sp('retribution');
    const unbroken = sp('unbroken'); // No Exceptions mastery
    const zeroTolerance = skillTree.has('hardpass_zero_tolerance');
    let regenBursts: { remaining: number; perSec: number }[] = [];

    // Deja Vu: echo & repetition.
    const lingeringEcho = sp('lingeringEcho');
    const buffDurationMult = 1 + (sp('buffDurationMult')?.amount ?? 0);
    const familiarFoe = sp('familiarFoe');
    const steadyRecall = sp('steadyRecall');
    const fadedScars = sp('fadedScars');
    const encore = sp('encore');
    const twiceAsNice = skillTree.has('dejavu_twice_as_nice');
    const undyingRecollection = skillTree.has('dejavu_undying_recollection');
    const groundhogDay = skillTree.has('dejavu_groundhog_day');
    let hitEnemiesThisFloor = new Set<EnemyEntity>();
    let encoreStacks = 0;
    let encoreRemaining = 0;

    // Bonky-town: instability as power.
    const chaoticMight = sp('chaoticMight');
    const volatileStrikes = sp('volatileStrikes');
    const entropy = sp('entropy');
    const adaptiveReflexes = sp('adaptiveReflexes');
    const wildConversion = sp('wildConversion');
    const doubledFateChance = skillTree.has('bonkytown_double_or_nothing') ? 1 : 0;
    let dodgeReflexRemaining = 0;

    // Thoughts & Prayers: raw vitality.
    const resilientFlesh = sp('resilientFlesh');
    const overgrowth = sp('overgrowth');
    const healMult = 1 + (sp('healMult')?.amount ?? 0);
    const bondedSpirit = sp('bondedSpirit'); // Bring a Friend mastery
    const unkillable = skillTree.has('thoughtsprayers_unkillable');
    let bondedSpiritTimer = 0;

    // Zoomies: bending the moment.
    const briefReprieve = sp('briefReprieve');
    const tickTock = sp('tickTock');
    const borrowedMoments = sp('borrowedMoments');
    const rewind = sp('rewind'); // Do-Over mastery
    let rewindUsedThisFloor = false;
    const REWIND_SNAPSHOT_INTERVAL = 0.5;
    let rewindSnapshotTimer = 0;
    let rewindBuffer: { x: number; y: number; hp: number }[] = [];

    const elementAmp = makeElementAmplifier(opts.rhunes, rhuneAmp);
    const moveTrailConfigs = getMoveTrailConfigs(opts.rhunes, rhuneAmp);
    const auraConfigs = getAuraConfigs(opts.rhunes, rhuneAmp);
    const moveTrailTimers = moveTrailConfigs.map(() => 0);
    const auraTimers: number[] = auraConfigs.map(() => 0);
    let onMoveProcTimer = 0;
    let elementBoosts: ElementBoost[] = [];
    let revivedThisFloor = false;

    // Weapons carry their own damage/reach; anything the REST of the build adds
    // (jewelry, Rhunes, skill nodes, Pillars) is a bonus every weapon shares.
    const weapons: Weapon[] = opts.weapons.length > 0 ? opts.weapons : [FISTS];
    const weaponCooldowns = weapons.map((_, i) => i * 0.25);
    function weaponStat(weapon: Weapon, stat: 'damage' | 'aoeRadius' | 'projectileSpeed', fallback: number): number {
        const onWeapons = opts.weapons.reduce((sum, w) => sum + (w.stats[stat] ?? 0), 0);
        return (weapon.stats[stat] ?? fallback) + (stats[stat] - onWeapons);
    }

    // --- player ---
    let hero = look.hero();
    actors.addChild(hero.root);
    const player = {
        x: ARENA_CENTER.x,
        y: ARENA_CENTER.y,
        vx: 0,
        vy: 0,
        facing: { x: 0.7, y: 0.7 } as Vec,
        hp: stats.maxHp,
        maxHp: stats.maxHp,
        invuln: 0,
    };
    const playerVel: Vec = { x: 0, y: 0 };
    const dash = { time: 0, iframes: 0, x: 0, y: 0, charges: FEEL.dash.charges as number, recharge: 0, perfectUsed: false };
    let slamCharge = 0;
    let slamRaise = 0; // >0 while the hammer is going up
    let bulletTime = 0; // perfect-dodge window: enemies crawl, you don't

    // --- time control ---
    let freeze = 0;
    let freezeSpacing = 0;
    let slowmo = 0;
    /** Brief stop on impact. Minor hits are rate-limited so a crowd doesn't turn into a slideshow. */
    function hitstop(seconds: number, important = false) {
        if (!important && freezeSpacing > 0) return;
        freeze = Math.max(freeze, seconds);
        freezeSpacing = FEEL.hitstop.spacing;
    }

    // --- run state ---
    let enemies: EnemyEntity[] = [];
    let spawnQueue: EnemyDef[] = [];
    let arrivals: Arrival[] = [];
    let spawnTimer = 0;
    let attackGap = 0;
    let projectiles: Projectile[] = [];
    let bolts: EnemyBolt[] = [];
    let lootOrbs: LootOrb[] = [];
    let hazards: Hazard[] = [];
    let pillarPicks: PillarPick[] = [];
    let columns: Column[] = [];
    /** Parallel to `columns`; null for pits, which are part of the floor. */
    let columnViews: (PropView | null)[] = [];
    let columnRise = 0;
    let lastKill: Vec = { ...ARENA_CENTER };
    let lastFloorLoot: { items: ItemInstance[]; rhunes: RhuneInstance[]; parts: Partial<Record<PartKind, number>> } = { items: [], rhunes: [], parts: {} };

    let floor = 1;
    let kills = 0;
    let killsNeeded = 0;
    let phase: 'combat' | 'looting' | 'pillars' | 'transition' | 'dead' = 'combat';
    let transitionTimer = 0;
    let deathTimer = 0;
    let elapsedSeconds = 0;
    let totalKills = 0;
    let bossKills = 0;

    // --- HUD reporting: only when the displayed value actually changes ---
    let shownHp = '';
    function reportHp() {
        const key = `${Math.ceil(player.hp)}/${Math.round(player.maxHp)}`;
        if (key === shownHp) return;
        shownHp = key;
        opts.onHpChange(player.hp, player.maxHp);
    }
    let shownAbilities = '';
    function reportAbilities() {
        const slam = slamCharge >= 100 ? 100 : Math.floor(slamCharge / 4) * 4;
        const key = `${slam}/${dash.charges}`;
        if (key === shownAbilities) return;
        shownAbilities = key;
        opts.onAbilityChange({ slam, dashes: dash.charges, dashMax: FEEL.dash.charges, dashCooldown: dash.recharge });
    }
    function gainSlam(amount: number) {
        const was = slamCharge;
        slamCharge = Math.min(100, slamCharge + amount);
        if (was < 100 && slamCharge >= 100) {
            fx.ring(player.x, player.y, 90, 0xfbbf24, 0.5, { from: 10 });
            floatingText(player.x, player.y, 'SLAM READY', 0xfbbf24);
        }
        reportAbilities();
    }

    function isBossFloor(f: number): boolean {
        return f % 10 === 0;
    }

    function spawnCountForFloor(f: number): number {
        return Math.min(Math.round((8 + Math.floor(f * 1.5) + (opts.tier - 1) * 3) * pillarEnemySpawnMult), 60);
    }

    function statMultForFloor(f: number): number {
        return tierDef.enemyStatMult * (1 + f * (tierDef.floorScaleRate ?? 0.035));
    }

    // ---------------------------------------------------------------- floors

    function buildColumns() {
        columns = rollColumns(isBossFloor(floor), player);
        columnRise = 0;
        raiseColumns();
    }

    function raiseColumns() {
        for (const v of columnViews) v?.root.destroy({ children: true });
        columnViews = columns.map((c) => {
            if (c.pit || c.pillar) return null;
            const v = look.column(c.radius);
            place(v.root, c.x, c.y);
            v.setRise(columnRise);
            actors.addChild(v.root);
            return v;
        });
    }

    /** The world changes clothes; the fight doesn't notice. */
    function swapLook(id: LookId) {
        const old = look;
        look = createLook(id, app.renderer);
        wearBuild();
        fx.setLook(look);
        backdrop.tint = look.background;
        const oldFloor = floorView;
        floorView = look.arenaFloor(ARENA_SIZE, tierDef.color);
        world.addChildAt(floorView, 1);
        oldFloor.destroy({ children: true });

        const shown = hero.root.visible;
        hero.root.destroy({ children: true });
        hero = look.hero();
        hero.root.visible = shown;
        actors.addChild(hero.root);
        for (const e of enemies) {
            e.view.root.destroy({ children: true });
            e.view = look.enemy(e.def, e.isBoss);
            actors.addChild(e.view.root);
        }
        raiseColumns();
        const replace = (from: Container, to: Container) => {
            to.position.copyFrom(from.position);
            to.zIndex = from.zIndex;
            to.visible = from.visible;
            from.destroy({ children: true });
            actors.addChild(to);
            return to;
        };
        for (const p of projectiles) p.g = replace(p.g, look.projectile(ELEMENT_COLOR[p.element], false));
        for (const b of bolts) b.g = replace(b.g, look.projectile(look.danger, true));
        for (const o of lootOrbs) o.g = replace(o.g, look.loot(o.color, o.rank));
        for (const p of pillarPicks) {
            p.view.root.destroy({ children: true });
            p.view = pillarView(p.def, p.x, p.y);
            p.view.root.on('pointertap', () => resolvePillarChoice(p));
        }
        old.destroy();
    }

    function startFloor() {
        revivedThisFloor = false;
        kills = 0;
        buildColumns();
        if (isBossFloor(floor)) {
            const def = pickBoss();
            killsNeeded = 1;
            spawnQueue = [];
            const at = randomSpot(player, 380, 520, columns);
            arrivals.push({ ...at, def, timer: 1.1, isBoss: true });
            const hp = def.hp * statMultForFloor(floor) * pillarEnemyHpMult;
            opts.onBossHpChange(hp, hp, def.name);
            camera.shake(0.5);
        } else {
            killsNeeded = spawnCountForFloor(floor);
            spawnQueue = Array.from({ length: killsNeeded }, () => pickEnemy(floor));
            spawnTimer = 0.35;
        }
        opts.onKillsChange(kills, killsNeeded);
    }

    /** Feed the floor in packs: pressure ramps instead of arriving all at once. */
    function stepSpawns(dt: number) {
        spawnTimer -= dt;
        const present = enemies.length + arrivals.length;
        const cap = Math.min(8 + Math.floor(floor * 0.8), 30);
        if (spawnQueue.length > 0 && present < cap && (spawnTimer <= 0 || present === 0)) {
            const pack = Math.min(spawnQueue.length, cap - present, 3 + Math.floor(Math.random() * 3));
            const center = randomSpot(player, 300, 520, columns);
            for (const def of spawnQueue.splice(0, pack)) {
                const at = { x: center.x + (Math.random() - 0.5) * 150, y: center.y + (Math.random() - 0.5) * 150 };
                collide(at, def.radius, columns);
                markArrival(def, at, 0.55 + Math.random() * 0.3);
            }
            spawnTimer = 1.6;
        }
        arrivals = arrivals.filter((a) => {
            a.timer -= dt;
            if (a.timer > 0) return true;
            createEnemy(a);
            return false;
        });
    }

    function markArrival(def: EnemyDef, at: Vec, seconds: number) {
        arrivals.push({ ...at, def, timer: seconds, isBoss: false });
        fx.ring(at.x, at.y, 6, def.color, seconds, { from: def.radius * 2.6 });
    }

    function createEnemy(a: Arrival) {
        const { def } = a;
        const hp = def.hp * statMultForFloor(floor) * pillarEnemyHpMult;
        const view = look.enemy(def, a.isBoss);
        actors.addChild(view.root);
        const e = {
            def, x: a.x, y: a.y, facing: { x: 1, y: 0 }, windup: 0, moving: 0,
            hp, maxHp: hp, damage: def.damage, speed: def.speed * pillarEnemySpeedMult, radius: def.radius,
            view, kx: 0, ky: 0, appear: 0, dead: false, statuses: [], shockMult: 1, isBoss: a.isBoss,
        } as unknown as EnemyEntity;
        e.brain = createBrain(e);
        e.world = {
            player,
            playerVel,
            claimSlot: () => claimAttackSlot(e),
            telegraphCircle: fx.telegraphCircle,
            telegraphLine: fx.telegraphLine,
            hitCircle(from, x, y, radius, damageMult) {
                fx.ring(x, y, radius, look.danger, 0.28, { from: radius * 0.6, fill: true, alpha: 0.5 });
                fx.burst(x, y, 4, 0x8b93a7, Math.round(radius / 12), 150 + radius);
                if (radius > 90) camera.shake(0.22);
                if (Math.hypot(player.x - x, player.y - y) <= radius + FEEL.playerRadius * 0.5) hurtPlayer(e.damage * damageMult, from as EnemyEntity);
            },
            hitBody(from, reach, damageMult) {
                if (Math.random() < 0.5) fx.burst(from.x, from.y, 3, 0x8b93a7, 1, 90);
                if (Math.hypot(player.x - from.x, player.y - from.y) > reach + FEEL.playerRadius) return false;
                hurtPlayer(e.damage * damageMult, e);
                return true;
            },
            shoot(from, angle, speed, damageMult) {
                const g = look.projectile(look.danger, true);
                actors.addChild(g);
                bolts.push({ x: from.x, y: from.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, damageMult, from: e, life: 5, g });
            },
            summon(from, defId, count) {
                for (let i = 0; i < count; i++) {
                    const at = randomSpot(from, 90, 180, columns);
                    markArrival(getEnemy(defId), at, 0.6);
                }
            },
        };
        enemies.push(e);
        fx.burst(e.x, e.y, 6, def.color, a.isBoss ? 40 : 7, a.isBoss ? 420 : 190);
        if (a.isBoss) {
            camera.shake(0.8);
            camera.punch(0.05);
            fx.ring(e.x, e.y, 330, def.color, 0.7);
        }
    }

    function claimAttackSlot(e: EnemyEntity): boolean {
        if (e.isBoss) return true;
        if (attackGap > 0) return false;
        const busy = enemies.filter((o) => o.brain.isAttacking()).length;
        if (busy >= Math.min(3 + Math.floor(floor / 3), 10)) return false;
        attackGap = 0.13;
        return true;
    }

    function floatingText(x: number, y: number, msg: string, color: number) {
        fx.number(x, y, msg, color, 0.9);
    }

    // ---------------------------------------------------------------- damage

    function applyStatus(enemy: EnemyEntity, application: StatusApplication) {
        const existing = enemy.statuses.find((s) => s.status === application.status);
        if (existing) {
            existing.magnitude = application.magnitude;
            existing.remaining = application.duration;
        } else {
            enemy.statuses.push({ status: application.status, magnitude: application.magnitude, remaining: application.duration, tickTimer: 0 });
        }
    }

    function healPlayer(amount: number) {
        if (amount <= 0 || phase === 'dead') return;
        player.hp = Math.min(player.maxHp, player.hp + amount * healMult);
        reportHp();
    }

    const ALL_STATUSES: StatusType[] = ['slow', 'burn', 'poison', 'shock', 'stun'];
    const STATUS_BASE: Record<StatusType, { magnitude: number; duration: number }> = {
        slow: { magnitude: 0.3, duration: 2 },
        burn: { magnitude: 4, duration: 3 },
        poison: { magnitude: 3, duration: 3 },
        shock: { magnitude: 0.15, duration: 2 },
        stun: { magnitude: 1, duration: 0.4 },
    };
    function randomStatusApplication(): StatusApplication {
        const status = ALL_STATUSES[Math.floor(Math.random() * ALL_STATUSES.length)];
        const base = STATUS_BASE[status];
        return { status, magnitude: base.magnitude, duration: base.duration * buffDurationMult };
    }
    const RANDOM_ELEMENTS: Element[] = ['fire', 'ice', 'lightning', 'poison', 'arcane'];
    const ELEMENT_STATUS_RIDER: Partial<Record<Element, StatusType>> = { fire: 'burn', ice: 'slow', lightning: 'shock', poison: 'poison' };

    /** Base damage (already element-tagged) + flat elemental stat adds + temp elementBoosts, each independently amplified, crit applied once to the total, then every damage-scaling skill node in one pass. */
    function computeHitDamage(baseDamage: number, weaponElement: Element, target: EnemyEntity | null): { total: number; crit: boolean; element: Element; wildConverted: boolean } {
        const wildConvertChance = wildConversion?.amount ?? 0;
        const wildConverted = wildConvertChance > 0 && Math.random() < wildConvertChance;
        const element = wildConverted ? RANDOM_ELEMENTS[Math.floor(Math.random() * RANDOM_ELEMENTS.length)] : weaponElement;
        const crit = Math.random() < stats.critChance;
        const components: Partial<Record<Element, number>> = {};
        components[element] = (components[element] ?? 0) + baseDamage;
        if (stats.fireDamage) components.fire = (components.fire ?? 0) + stats.fireDamage;
        if (stats.iceDamage) components.ice = (components.ice ?? 0) + stats.iceDamage;
        if (stats.lightningDamage) components.lightning = (components.lightning ?? 0) + stats.lightningDamage;
        if (stats.poisonDamage) components.poison = (components.poison ?? 0) + stats.poisonDamage;
        if (stats.arcaneDamage) components.arcane = (components.arcane ?? 0) + stats.arcaneDamage;
        for (const boost of elementBoosts) components[boost.element] = (components[boost.element] ?? 0) + boost.amount;
        let total = 0;
        for (const [el, val] of Object.entries(components)) {
            const mult = elementAmp(el as Element) * (el === 'physical' ? 1 : elementalDamageMult);
            total += (val as number) * mult;
        }
        if (crit) total *= 1.8 + stats.critDamage;

        if (familiarFoe && target && hitEnemiesThisFloor.has(target)) total *= 1 + familiarFoe.amount;
        if (encoreStacks > 0 && encore) total *= 1 + encoreStacks * encore.amount;
        if (chaoticMight) total *= 1 + chaoticMight.amount + Math.random() * chaoticMight.amount2;
        if (entropy && target && target.statuses.length >= 2) total *= 1 + entropy.amount;
        if (groundhogDay) total *= 1 + Math.min(1, 0.01 * floor);

        return { total, crit, element, wildConverted };
    }

    function spawnExplosion(x: number, y: number, radius: number, element: Element) {
        const color = ELEMENT_COLOR[element];
        fx.ring(x, y, radius, color, 0.3, { from: radius * 0.3, fill: true, alpha: 0.55 });
        fx.ring(x, y, radius * 1.1, 0xffffff, 0.35);
        fx.burst(x, y, 10, color, 10, 260);
        camera.shake(0.12);
    }

    function addProjectile(p: Omit<Projectile, 'g' | 'hitIds'>) {
        const g = look.projectile(ELEMENT_COLOR[p.element], false);
        place(g, p.x, p.y, 20);
        actors.addChild(g);
        projectiles.push({ ...p, g, hitIds: new Set() });
    }

    function spawnProjectileBurst(x: number, y: number, count: number, damage: number, element: Element, source: DamageSource) {
        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
            addProjectile({ x, y, vx: Math.cos(angle) * 380, vy: Math.sin(angle) * 380, damage, crit: false, life: 1.5, pierceRemaining: 1, source, splashRadius: 0, element });
        }
    }

    /** Executes one already-rarity-scaled proc effect (Rhune onKill result or item proc affix). */
    function executeProcEffect(effect: ProcEffect, originX: number, originY: number, target: EnemyEntity | null) {
        switch (effect.kind) {
            case 'statusApply':
                if (target) applyStatus(target, { status: effect.status, magnitude: effect.magnitude, duration: effect.duration });
                break;
            case 'projectileBurst':
                spawnProjectileBurst(originX, originY, effect.count, effect.damage, effect.element, 'proc');
                break;
            case 'heal':
                healPlayer(effect.amount);
                break;
            case 'elementBoost':
                elementBoosts.push({ element: effect.element, amount: effect.amount, remaining: effect.duration, duration: effect.duration });
                break;
            case 'explosion':
                spawnExplosion(originX, originY, effect.radius, effect.element);
                for (const other of [...enemies]) {
                    if (Math.hypot(other.x - originX, other.y - originY) <= effect.radius) {
                        damageEnemy(other, effect.damage, false, 'proc');
                    }
                }
                break;
            case 'currency':
                opts.onCurrencyEarned(effect.amount);
                break;
        }
    }

    function runItemProcs(cause: Parameters<typeof rollProcAffixes>[1], originX: number, originY: number, target: EnemyEntity | null) {
        for (const fired of rollProcAffixes(opts.procAffixes, cause)) {
            executeProcEffect(scaleProcEffect(fired.effect, fired.rarityMult), originX, originY, target);
        }
    }

    function handleOnKillProcs(deadEnemy: EnemyEntity) {
        for (const proc of rollOnKillProcs(opts.rhunes, rhuneAmp)) {
            if (proc.result === 'explosion') {
                spawnExplosion(deadEnemy.x, deadEnemy.y, 90, 'physical');
                for (const other of [...enemies]) {
                    if (Math.hypot(other.x - deadEnemy.x, other.y - deadEnemy.y) <= 90) {
                        damageEnemy(other, proc.magnitude, false, 'proc');
                    }
                }
            } else if (proc.result === 'currency') {
                opts.onCurrencyEarned(Math.max(1, Math.round(proc.magnitude)));
            } else if (proc.result === 'heal') {
                healPlayer(proc.magnitude);
            }
        }
        runItemProcs('onKill', deadEnemy.x, deadEnemy.y, null);
        if (stats.healOnKill > 0) healPlayer(stats.healOnKill);

        // Deja Vu: Encore — kills stack a temporary damage buff.
        if (encore) {
            encoreStacks = Math.min(10, encoreStacks + 1);
            encoreRemaining = encore.amount2;
        }
        // Zoomies: Borrowed Moments — kills have a chance to knock weapon cooldowns down.
        if (borrowedMoments && Math.random() < borrowedMoments.amount) {
            for (let i = 0; i < weaponCooldowns.length; i++) weaponCooldowns[i] *= 1 - borrowedMoments.amount2;
        }
    }

    /** `element` is the actually-dealt element (may differ from the weapon's own if Wild Conversion randomized it) — only weapon hits pass it. `wildConverted` says whether THIS hit was the one Wild Conversion randomized, so the status rider only applies when it actually fired. `knock` is velocity away from the player. */
    function damageEnemy(enemy: EnemyEntity, amount: number, crit: boolean, source: DamageSource, element?: Element, wildConverted?: boolean, knock = 0) {
        if (enemy.dead) return;
        const finalAmount = amount * enemy.shockMult;
        enemy.hp -= finalAmount;
        const color = crit ? 0xfbbf24 : source === 'weapon' ? 0xffffff : source === 'dot' && element ? ELEMENT_COLOR[element] : 0xc4b5fd;
        fx.number(enemy.x, enemy.y, `${Math.max(1, Math.round(finalAmount))}`, color, crit ? 1.35 : source === 'dot' ? 0.6 : 0.85);
        if (finalAmount > 0 && stats.lifesteal > 0) healPlayer(finalAmount * stats.lifesteal);

        const away = awayFromPlayer(enemy);
        if (source !== 'dot') {
            enemy.view.hit(Math.min(1, finalAmount / enemy.maxHp));
            look.mark('hit', enemy.x, enemy.y, enemy.def.color, enemy.radius, away);
            fx.burst(enemy.x, enemy.y, enemy.radius, crit ? 0xfbbf24 : 0xffffff, crit ? 7 : 3, crit ? 330 : 210, away);
        }
        if (source === 'weapon') {
            hitEnemiesThisFloor.add(enemy);
            const applications = rollOnHitStatuses(opts.rhunes, crit, rhuneAmp);
            for (const application of applications) {
                applyStatus(enemy, application);
                if (deepAttunement) applyStatus(enemy, { status: 'poison', magnitude: deepAttunement.amount, duration: 3 * buffDurationMult });
            }
            if (element && wildConverted) {
                const rider = ELEMENT_STATUS_RIDER[element];
                if (rider) applyStatus(enemy, { ...STATUS_BASE[rider], status: rider, duration: STATUS_BASE[rider].duration * buffDurationMult });
            }
            if (kindling && applications.length === 0 && Math.random() < kindling.amount) applyStatus(enemy, randomStatusApplication());
            if (volatileStrikes && Math.random() < volatileStrikes.amount) applyStatus(enemy, randomStatusApplication());
            runItemProcs('onHit', enemy.x, enemy.y, enemy);
            if (crit) {
                runItemProcs('onCrit', enemy.x, enemy.y, enemy);
                hitstop(FEEL.hitstop.crit);
                camera.shake(0.1);
            }
            // The knockback stat is a distance; decay turns this velocity into exactly that.
            let push = (knock + stats.knockback * FEEL.knockDecay) * (enemy.isBoss ? 0.08 : Math.min(1.2, 18 / enemy.radius));
            if (!enemy.isBoss && headingForPit(enemy, away)) push = Math.max(push, FEEL.pitShove.push);
            enemy.kx += away.x * push;
            enemy.ky += away.y * push;
        }
        if (enemy.isBoss) opts.onBossHpChange(Math.max(0, enemy.hp), enemy.maxHp, enemy.def.name);
        if (enemy.hp <= 0) killEnemy(enemy);
    }

    function headingForPit(p: Vec, dir: Vec): boolean {
        return columns.some((c) => {
            if (!c.pit) return false;
            const d = Math.hypot(c.x - p.x, c.y - p.y);
            return d < c.radius + FEEL.pitShove.reach && (c.x - p.x) * dir.x + (c.y - p.y) * dir.y > d * 0.75;
        });
    }

    function awayFromPlayer(p: Vec): Vec {
        const dx = p.x - player.x;
        const dy = p.y - player.y;
        const d = Math.hypot(dx, dy) || 1;
        return { x: dx / d, y: dy / d };
    }

    function killEnemy(enemy: EnemyEntity, fell = false) {
        if (enemy.dead) return;
        enemy.dead = true;
        enemy.brain.destroy();
        enemies = enemies.filter((e) => e !== enemy);
        lastKill = { x: enemy.x, y: enemy.y };
        kills += 1;
        totalKills += 1;
        if (enemy.isBoss) bossKills += 1;
        opts.onKillsChange(kills, killsNeeded);

        const away = awayFromPlayer(enemy);
        enemy.view.die(away, fell);
        if (!fell) look.mark('death', enemy.x, enemy.y, enemy.def.color, enemy.radius, enemy.isBoss ? undefined : away);
        fx.burst(enemy.x, enemy.y, enemy.radius, enemy.def.color, enemy.isBoss ? 90 : 9 + Math.round(enemy.radius / 3), enemy.isBoss ? 560 : 290, enemy.isBoss ? undefined : away);
        fx.ring(enemy.x, enemy.y, enemy.radius * 3, enemy.def.color, 0.3);
        if (enemy.isBoss) {
            hitstop(FEEL.hitstop.bossKill, true);
            slowmo = 0.9;
            camera.shake(1);
            camera.punch(0.09);
            for (let i = 1; i <= 3; i++) fx.ring(enemy.x, enemy.y, 180 * i, 0xffffff, 0.35 + i * 0.2);
            // The brood dies with it.
            arrivals = [];
            for (const other of [...enemies]) killEnemy(other);
        } else {
            hitstop(FEEL.hitstop.kill);
            camera.shake(0.07 + enemy.radius / 260);
        }
        if (slamRaise <= 0) gainSlam(FEEL.slam.perKill);
        handleOnKillProcs(enemy);
    }

    /** One incoming hit, with every defensive layer in order. */
    function hurtPlayer(rawDamage: number, e: EnemyEntity) {
        if (phase === 'dead') return;
        if (dash.iframes > 0) {
            if (!dash.perfectUsed) perfectDodge();
            return;
        }
        if (player.invuln > 0 || slamRaise > 0) return;
        player.invuln = 0.55 + stats.invulnDuration;

        const dodgeBoost = dodgeReflexRemaining > 0 && adaptiveReflexes ? adaptiveReflexes.amount : 0;
        const dodged = Math.random() < stats.dodgeChance + dodgeBoost;
        const blocked = !dodged && Math.random() < stats.blockChance;
        if (dodged) {
            floatingText(player.x, player.y, 'Dodge!', 0x38bdf8);
            if (adaptiveReflexes) dodgeReflexRemaining = adaptiveReflexes.amount2;
            triggerBriefReprieve();
            return;
        }
        const counter = () => {
            if (retribution && Math.random() < retribution.amount2) damageEnemy(e, retribution.amount, false, 'proc');
        };
        if (blocked) {
            floatingText(player.x, player.y, 'Block!', 0x818cf8);
            fx.ring(player.x, player.y, 60, 0x818cf8, 0.25);
            counter();
            return;
        }

        const afterArmor = Math.max(1, rawDamage * statMultForFloor(floor) * pillarEnemyDamageMult - stats.armor);
        const flatDr = stats.damageReduction + (resilientFlesh && player.hp / player.maxHp > 0.5 ? resilientFlesh.amount : 0);
        let taken = afterArmor * (1 - flatDr);
        if (unbroken) taken = Math.min(taken, player.maxHp * unbroken.amount);
        player.hp = Math.max(0, player.hp - taken);
        reportHp();
        opts.onHurt();
        const weight = Math.min(1, taken / player.maxHp);
        hero.hit(0.5 + weight);
        hitstop(FEEL.hitstop.hurt, true);
        camera.shake(0.35 + weight * 0.6);
        fx.number(player.x, player.y, `-${Math.ceil(taken)}`, look.danger, 1.1);
        fx.burst(player.x, player.y, 20, look.danger, 12, 280);
        look.mark('hurt', player.x, player.y, look.danger, FEEL.playerRadius);

        const thornsHits = zeroTolerance ? 2 : 1;
        for (let i = 0; i < thornsHits; i++) {
            if (stats.thorns > 0) damageEnemy(e, stats.thorns, false, 'thorns');
            if (stats.thornsPercent > 0) damageEnemy(e, taken * stats.thornsPercent, false, 'thorns');
        }
        counter();
        if (measuredRecovery) regenBursts.push({ remaining: measuredRecovery.amount2, perSec: measuredRecovery.amount / measuredRecovery.amount2 });
        runItemProcs('onBeingHit', player.x, player.y, e);
        if (player.hp <= 0) lethalHit();
    }

    function triggerBriefReprieve() {
        if (!briefReprieve || Math.random() >= briefReprieve.amount) return;
        for (const other of enemies) {
            if (Math.hypot(other.x - player.x, other.y - player.y) <= briefReprieve.amount2 + other.radius) applyStatus(other, { status: 'slow', magnitude: 0.4, duration: 1.2 });
        }
    }

    function lethalHit() {
        if (rewind && !rewindUsedThisFloor && rewindBuffer.length > 0) {
            rewindUsedThisFloor = true;
            const snapshot = rewindBuffer[0];
            player.x = snapshot.x;
            player.y = snapshot.y;
            player.hp = Math.max(1, snapshot.hp);
            player.invuln = 1.5;
            floatingText(player.x, player.y, 'Do-Over!', 0xfacc15);
        } else if (!revivedThisFloor && (unkillable || Math.random() < stats.reviveChance)) {
            revivedThisFloor = true;
            player.hp = 1;
            player.invuln = 1.2;
            floatingText(player.x, player.y, 'Revived!', 0xfbbf24);
        } else {
            // Let it land: the world slows, you shatter, THEN the recap appears.
            phase = 'dead';
            deathTimer = 1.3;
            slowmo = 1.3;
            hero.root.visible = false;
            camera.shake(1);
            fx.burst(player.x, player.y, 24, 0xffffff, 60, 430);
            fx.ring(player.x, player.y, 260, look.danger, 0.8);
        }
        reportHp();
    }

    // ---------------------------------------------------------------- player verbs

    function perfectDodge() {
        dash.perfectUsed = true;
        bulletTime = FEEL.perfect.time;
        weaponCooldowns.fill(0);
        floatingText(player.x, player.y, 'PERFECT', 0x67e8f9);
        fx.ring(player.x, player.y, 320, 0x67e8f9, 0.6);
        camera.punch(0.05);
        gainSlam(FEEL.perfect.slam);
        triggerBriefReprieve();
    }

    function tryDash(dir: Vec) {
        if (dash.time > 0 || slamRaise > 0 || dash.charges <= 0 || !consumeAction('dash')) return;
        const d = dir.x !== 0 || dir.y !== 0 ? dir : player.facing;
        dash.x = d.x;
        dash.y = d.y;
        player.facing = d;
        dash.time = FEEL.dash.time;
        dash.iframes = FEEL.dash.time + FEEL.dash.grace + stats.invulnDuration;
        dash.perfectUsed = false;
        dash.charges -= 1;
        if (dash.recharge <= 0) dash.recharge = FEEL.dash.recharge;
        fx.ring(player.x, player.y, 55, 0xffffff, 0.25);
        fx.burst(player.x, player.y, 8, 0xcbd5e1, 8, 220, { x: -d.x, y: -d.y });
        look.mark('trail', player.x + d.x * 90, player.y + d.y * 90, 0xe2e8f0, 34, d);
        reportAbilities();
    }

    function trySlam() {
        if (slamCharge < 100 || slamRaise > 0 || dash.time > 0 || !peekAction('slam')) return;
        consumeAction('slam');
        slamCharge = 0;
        slamRaise = FEEL.slam.raise;
        reportAbilities();
    }

    function landSlam() {
        const best = weapons.reduce((a, b) => (weaponStat(b, 'damage', 5) > weaponStat(a, 'damage', 5) ? b : a));
        const radius = FEEL.slam.radius + Math.max(0, weaponStat(best, 'aoeRadius', 0));
        const { x, y } = player;
        hitstop(FEEL.hitstop.slam, true);
        camera.shake(0.85);
        camera.punch(0.07);
        fx.ring(x, y, radius, 0xfbbf24, 0.45, { fill: true, from: 20, alpha: 0.6 });
        fx.ring(x, y, radius * 1.15, 0xffffff, 0.5);
        fx.ring(x, y, radius * 0.7, 0xf59e0b, 0.7);
        fx.burst(x, y, 4, 0x8b93a7, 34, 460);
        fx.burst(x, y, 10, 0xfbbf24, 22, 360);
        look.mark('slam', x, y, 0xfbbf24, radius);
        bolts = bolts.filter((b) => {
            if (Math.hypot(b.x - x, b.y - y) > radius) return true;
            fx.burst(b.x, b.y, 18, look.danger, 3, 160);
            b.g.destroy({ children: true });
            return false;
        });
        for (const e of [...enemies]) {
            const dist = Math.hypot(e.x - x, e.y - y);
            if (dist > radius + e.radius) continue;
            const { total, crit, element, wildConverted } = computeHitDamage(weaponStat(best, 'damage', 5), best.element, e);
            e.brain.cancel(0.5);
            applyStatus(e, { status: 'stun', magnitude: 1, duration: FEEL.slam.stun });
            damageEnemy(e, total * FEEL.slam.damageMult, crit, 'weapon', element, wildConverted, FEEL.slam.knock * (1 - (dist / (radius + e.radius)) * 0.5));
        }
    }

    function findNearestEnemy(): EnemyEntity | null {
        let nearest: EnemyEntity | null = null;
        let nearestDist = Infinity;
        for (const e of enemies) {
            const d = Math.hypot(e.x - player.x, e.y - player.y) - e.radius;
            if (d < nearestDist) {
                nearestDist = d;
                nearest = e;
            }
        }
        return nearest;
    }

    /** One melee hit against one enemy — factored out so Twice as Nice (guaranteed 2x) and Lingering Echo (chance to repeat) can both just call this again. */
    function applyMeleeHit(enemy: EnemyEntity, weapon: Weapon) {
        const base = weaponStat(weapon, 'damage', 5);
        const { total, crit, element, wildConverted } = computeHitDamage(base, weapon.element, enemy);
        damageEnemy(enemy, total, crit, 'weapon', element, wildConverted, 90);
        if (lingeringEcho && Math.random() < lingeringEcho.amount) {
            const echo = computeHitDamage(base, weapon.element, enemy);
            damageEnemy(enemy, echo.total, echo.crit, 'weapon', echo.element, echo.wildConverted);
        }
    }

    /** Both attack kinds return false when nothing is in reach, so the weapon stays cocked and answers the instant something is. */
    function fireMelee(weapon: Weapon, interval: number): boolean {
        const radius = weaponStat(weapon, 'aoeRadius', 60) + 30;
        const inReach = (e: EnemyEntity) => Math.hypot(e.x - player.x, e.y - player.y) <= radius + e.radius;
        if (!enemies.some(inReach)) return false;
        hero.swing(Math.min(0.34, interval * 0.8));
        look.mark('swing', player.x, player.y, ELEMENT_COLOR[weapon.element], radius);
        fx.ring(player.x, player.y, radius, ELEMENT_COLOR[weapon.element], 0.22, { from: radius * 0.55, alpha: 0.65 });
        const strikes = twiceAsNice ? 2 : 1;
        for (let s = 0; s < strikes; s++) {
            for (const enemy of enemies.filter(inReach)) {
                applyMeleeHit(enemy, weapon);
                gainSlam(FEEL.slam.perHit);
            }
        }
        return true;
    }

    function fireRanged(weapon: Weapon): boolean {
        const nearest = findNearestEnemy();
        if (!nearest || Math.hypot(nearest.x - player.x, nearest.y - player.y) > FEEL.rangedReach) return false;
        const baseAngle = Math.atan2(nearest.y - player.y, nearest.x - player.x);
        const speed = weaponStat(weapon, 'projectileSpeed', 500);
        const shotCount = 1 + Math.floor(stats.projectileCount);
        const pierceRemaining = 1 + Math.floor(stats.pierce);
        const spreadStep = 0.16;
        const startAngle = baseAngle - (spreadStep * (shotCount - 1)) / 2;
        const volleys = twiceAsNice ? 2 : 1;
        const shoot = (angle: number, hit: ReturnType<typeof computeHitDamage>) =>
            addProjectile({
                x: player.x, y: player.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                damage: hit.total, crit: hit.crit, element: hit.element, wildConverted: hit.wildConverted,
                life: 1.6, pierceRemaining, source: 'weapon', splashRadius: stats.splashRadius,
            });
        for (let v = 0; v < volleys; v++) {
            for (let i = 0; i < shotCount; i++) {
                const angle = startAngle + spreadStep * i;
                const hit = computeHitDamage(weaponStat(weapon, 'damage', 5), weapon.element, nearest);
                shoot(angle, hit);
                if (doubledFateChance > 0 && Math.random() < doubledFateChance) shoot(angle + 0.3, hit);
            }
        }
        const dir = { x: Math.cos(baseAngle), y: Math.sin(baseAngle) };
        fx.burst(player.x + dir.x * 22, player.y + dir.y * 22, 20, ELEMENT_COLOR[weapon.element], 3, 170, dir);
        return true;
    }

    function spawnHazard(cfg: MoveTrailConfig) {
        const g = new Graphics().circle(0, 0, cfg.radius).fill(ELEMENT_COLOR[cfg.element]);
        g.position.set(player.x, player.y);
        hazardLayer.addChild(g);
        hazards.push({ x: player.x, y: player.y, radius: cfg.radius, status: cfg.status, magnitude: cfg.magnitude, statusDuration: cfg.duration, lifetime: cfg.hazardLifetime, remaining: cfg.hazardLifetime, g });
    }

    // Auras are always on, so their reach is always drawn.
    const auraRings = auraConfigs.map((cfg) => {
        const g = new Graphics().circle(0, 0, cfg.radius).fill({ color: STATUS_TINT[cfg.status], alpha: 0.07 }).circle(0, 0, cfg.radius).stroke({ width: 3, color: STATUS_TINT[cfg.status], alpha: 0.35 });
        hazardLayer.addChild(g);
        return g;
    });

    // ---------------------------------------------------------------- rewards

    function spawnFloorLoot(f: number) {
        const roll = rollFloorLoot(opts.tier, f, stats.luck, isBossFloor(f));
        lastFloorLoot = roll;
        const drops = [
            ...roll.items.map((it) => ({ rarity: it.rarity, name: itemDisplayName(it) })),
            ...roll.rhunes.map((r) => ({ rarity: r.rarity, name: getRhuneDef(r.rhuneDefId)?.name ?? 'Unknown Rhune' })),
        ];
        // Bursts out of whatever died last, like it was carrying all of it.
        drops.forEach((drop, i) => {
            const color = RARITIES[drop.rarity].color;
            const a = (i / drops.length) * Math.PI * 2 + Math.random() * 0.8;
            const d = 60 + Math.random() * 60;
            const to = { x: lastKill.x + Math.cos(a) * d, y: lastKill.y + Math.sin(a) * d };
            collide(to, 26, columns);
            const g = look.loot(color, RARITY_ORDER.indexOf(drop.rarity));
            g.visible = false;
            actors.addChild(g);
            const label = new Text({ text: drop.name, style: { fontFamily: look.fontFamily, fill: color, fontSize: 13, fontWeight: 'bold', stroke: { color: 0x000000, width: 3 } } });
            label.anchor.set(0.5, 1);
            label.visible = false;
            labels.addChild(label);
            lootOrbs.push({ ...lastKill, from: { ...lastKill }, to, flight: -i * 0.18, collecting: false, g, label, color, rank: RARITY_ORDER.indexOf(drop.rarity) });
        });
    }

    /** Returns true once everything has been picked up. */
    function stepLoot(dt: number): boolean {
        lootOrbs = lootOrbs.filter((orb) => {
            let z = 0;
            if (orb.flight < 1) {
                orb.flight = Math.min(1, orb.flight + dt * 2.1);
                const k = Math.max(0, orb.flight);
                orb.x = orb.from.x + (orb.to.x - orb.from.x) * k;
                orb.y = orb.from.y + (orb.to.y - orb.from.y) * k;
                z = Math.sin(k * Math.PI) * 120;
                orb.g.visible = orb.flight > 0;
                if (orb.flight >= 1) {
                    fx.ring(orb.x, orb.y, 60, 0xffffff, 0.3);
                    camera.shake(0.12);
                    orb.label.visible = true;
                }
            } else {
                const d = Math.hypot(player.x - orb.x, player.y - orb.y);
                if (d <= stats.magnetRadius + 20) orb.collecting = true;
                if (orb.collecting) {
                    const step = Math.min(d, 720 * dt);
                    orb.x += ((player.x - orb.x) / (d || 1)) * step;
                    orb.y += ((player.y - orb.y) / (d || 1)) * step;
                    z = 14;
                    if (d < 24) {
                        fx.burst(orb.x, orb.y, 20, orb.label.style.fill as number, 14, 240);
                        orb.g.destroy({ children: true });
                        orb.label.destroy();
                        return false;
                    }
                }
            }
            place(orb.g, orb.x, orb.y, z);
            const p = project(orb.x, orb.y, z + 34);
            orb.label.position.set(p.x, p.y);
            return true;
        });
        return lootOrbs.length === 0;
    }

    function pickTwoDistinctPillars(): PillarDef[] {
        const pool = [...PILLARS];
        const out: PillarDef[] = [];
        for (let i = 0; i < 2 && pool.length > 0; i++) {
            out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
        }
        return out;
    }

    const PILLAR_REACH = 125;
    const PILLAR_RADIUS = 38;

    function pillarView(def: PillarDef, x: number, y: number): PropView {
        const view = look.pillar(def.color, def.kind === 'specialized');
        view.setRise(0);
        place(view.root, x, y);
        view.root.eventMode = 'static';
        view.root.cursor = 'pointer';
        view.root.hitArea = new Circle(0, -80, 105);
        actors.addChild(view.root);
        return view;
    }

    function spawnPillarChoices() {
        pickTwoDistinctPillars().forEach((def, i) => {
            const side = i === 0 ? -1 : 1;
            const x = ARENA_CENTER.x + 135 * side;
            const y = ARENA_CENTER.y - 135 * side;
            const view = pillarView(def, x, y);
            const tag = def.kind === 'specialized' ? 'RISK\n' : '';
            const label = new Text({
                text: `${tag}${def.name}\n${def.description}`,
                style: { fontFamily: look.fontFamily, fill: 0xffffff, fontSize: 15, fontWeight: 'bold', align: 'center', wordWrap: true, wordWrapWidth: 200, stroke: { color: 0x000000, width: 4 } },
            });
            label.anchor.set(0.5, 1);
            const p = project(x, y, 192);
            label.position.set(p.x, p.y);
            label.alpha = 0;
            labels.addChild(label);
            const pick: PillarPick = { x, y, def, view, label, rise: -0.25 * i };
            view.root.on('pointertap', () => resolvePillarChoice(pick));
            pillarPicks.push(pick);
        });
        columns = [...columns, ...pillarPicks.map((p) => ({ x: p.x, y: p.y, radius: PILLAR_RADIUS, pillar: true }))];
        columnViews.push(...pillarPicks.map(() => null));
        camera.shake(0.3);
    }

    /** Tap a Pillar, or stand by it and interact. The other is discarded, never both. */
    function resolvePillarChoice(chosen: PillarPick) {
        if (phase !== 'pillars') return; // already resolved by the other pick
        applyPillar(chosen.def);
        pillarsTaken.push(chosen.def);
        wearBuild();
        fx.burst(chosen.x, chosen.y, 80, chosen.def.color, 46, 420);
        fx.ring(chosen.x, chosen.y, 260, chosen.def.color, 0.6);
        fx.ring(player.x, player.y, 70, chosen.def.color, 0.7, { from: 200 });
        camera.shake(0.45);
        camera.punch(0.04);
        for (const p of pillarPicks) {
            p.view.root.destroy({ children: true });
            p.label.destroy();
        }
        pillarPicks = [];
        beginTransition();
    }

    function stepPillars(dt: number) {
        let nearest: PillarPick | null = null;
        let best = PILLAR_REACH;
        for (const p of pillarPicks) {
            p.rise = Math.min(1, p.rise + dt * 2.6);
            p.view.setRise(easeOutBack(Math.max(0, p.rise)));
            p.label.alpha = Math.max(0, p.rise * 2 - 1);
            const d = Math.hypot(p.x - player.x, p.y - player.y);
            if (d < best) {
                best = d;
                nearest = p;
            }
        }
        for (const p of pillarPicks) p.view.setHighlight(p === nearest);
        if (nearest && nearest.rise >= 1 && consumeAction('interact')) resolvePillarChoice(nearest);
    }

    function applyPillar(def: PillarDef) {
        for (const [k, v] of Object.entries(def.playerMods)) {
            const stat = k as keyof StatBlock;
            stats[stat] = (stats[stat] ?? 0) + (v as number);
        }
        // Re-clamp the same way aggregateStats does, so stacked pillar picks can't blow past sane caps.
        // moveSpeed/fireRate aren't in aggregateStats's clamp list because gear/skill-tree sources are
        // naturally bounded — but Pillars stack every floor with no limit on an endless run, so on a
        // long climb they need their own ceiling. Without one, moveSpeed keeps growing until the player
        // crosses the whole arena in a single frame; the camera's smoothed follow (camera.ts) can't keep
        // up with that, so the world visibly detaches and "parallaxes" behind the player. Uncapped
        // fireRate does the same thing to the attack loop — cooldown collapses toward 0 and the weapon
        // fires every frame, flooding the screen with overlapping floating damage numbers.
        stats.critChance = Math.min(stats.critChance, 0.75);
        stats.lifesteal = Math.min(stats.lifesteal, 0.5);
        stats.dodgeChance = Math.min(stats.dodgeChance, 0.6);
        stats.damageReduction = Math.min(stats.damageReduction, 0.75);
        stats.reviveChance = Math.min(stats.reviveChance, 0.75);
        stats.blockChance = Math.min(stats.blockChance, 0.6);
        stats.thornsPercent = Math.min(stats.thornsPercent, 0.75);
        stats.moveSpeed = Math.min(stats.moveSpeed, 900);
        stats.fireRate = Math.min(stats.fireRate, 11); // attack rate is 1 + fireRate (+ small skill-tree bonuses on top)

        if (def.playerMods.maxHp) {
            player.maxHp = stats.maxHp;
            healPlayer(def.playerMods.maxHp);
        }

        if (def.enemyMods) {
            // Same reasoning, same fix: cap the compounding multiplier itself, not just its inputs.
            pillarEnemyHpMult = Math.min(pillarEnemyHpMult * (def.enemyMods.hpMult ?? 1), 10);
            pillarEnemyDamageMult = Math.min(pillarEnemyDamageMult * (def.enemyMods.damageMult ?? 1), 6);
            pillarEnemySpeedMult = Math.min(pillarEnemySpeedMult * (def.enemyMods.speedMult ?? 1), 4);
            pillarEnemySpawnMult = Math.min(pillarEnemySpawnMult * (def.enemyMods.spawnMult ?? 1), 3);
        }

        opts.onPillarChosen(def);
    }

    function beginTransition() {
        phase = 'transition';
        transitionTimer = 0.7;
    }

    function beginPillarChoiceOrTransition() {
        if (!tierDef.pillarsEnabled) {
            beginTransition();
            return;
        }
        phase = 'pillars';
        spawnPillarChoices();
    }

    function nextFloor() {
        floor += 1;
        opts.onFloorChange(floor, isBossFloor(floor));
        phase = 'combat';
        hitEnemiesThisFloor = new Set();
        rewindUsedThisFloor = false;
        rewindBuffer = [];
        if (!undyingRecollection) {
            encoreStacks = 0;
            encoreRemaining = 0;
        }
        for (const b of bolts) b.g.destroy({ children: true });
        bolts = [];
        fx.ring(player.x, player.y, 900, tierDef.color, 0.9, { from: 40 });
        startFloor();
    }

    function statusTint(enemy: EnemyEntity): number {
        for (const status of STATUS_TINT_PRIORITY) {
            if (enemy.statuses.some((s) => s.status === status)) return STATUS_TINT[status];
        }
        return 0xffffff;
    }

    /** Everything the build does on its own clock: companion, status spread, trails, auras, rewind snapshots. */
    function stepPassives(dt: number, isMoving: boolean) {
        // Thoughts & Prayers: Bring a Friend — a permanent passive companion ticking damage on the nearest enemy.
        if (bondedSpirit) {
            bondedSpiritTimer -= dt;
            if (bondedSpiritTimer <= 0) {
                bondedSpiritTimer = 1;
                const nearest = findNearestEnemy();
                if (nearest && Math.hypot(nearest.x - player.x, nearest.y - player.y) <= 260) {
                    damageEnemy(nearest, bondedSpirit.amount, false, 'proc');
                }
            }
        }

        // Glow Up: Chain Reaction — statused enemies have a chance to spread one status to a nearby enemy.
        if (elementalCascade) {
            elementalCascadeTimer -= dt;
            if (elementalCascadeTimer <= 0) {
                elementalCascadeTimer = 1;
                for (const e of enemies) {
                    if (e.statuses.length === 0 || Math.random() >= elementalCascade.amount) continue;
                    const spread = e.statuses[Math.floor(Math.random() * e.statuses.length)];
                    for (const other of enemies) {
                        if (other === e || Math.hypot(other.x - e.x, other.y - e.y) > elementalCascade.amount2) continue;
                        applyStatus(other, { status: spread.status, magnitude: spread.magnitude, duration: spread.remaining });
                        break;
                    }
                }
            }
        }

        // Zoomies: Do-Over — periodically snapshot position/HP so a lethal hit can be undone once per floor.
        if (rewind && !rewindUsedThisFloor) {
            rewindSnapshotTimer -= dt;
            if (rewindSnapshotTimer <= 0) {
                rewindSnapshotTimer = REWIND_SNAPSHOT_INTERVAL;
                rewindBuffer.push({ x: player.x, y: player.y, hp: player.hp });
                if (rewindBuffer.length > Math.ceil(rewind.amount / REWIND_SNAPSHOT_INTERVAL) + 1) rewindBuffer.shift();
            }
        }

        // Move trails: drop a hazard on an interval while moving.
        moveTrailConfigs.forEach((cfg, i) => {
            moveTrailTimers[i] -= dt;
            if (isMoving && moveTrailTimers[i] <= 0) {
                moveTrailTimers[i] = cfg.tickInterval;
                spawnHazard(cfg);
            }
        });

        // Item proc affixes that trigger while moving, throttled so it isn't a per-frame roll.
        onMoveProcTimer -= dt;
        if (isMoving && onMoveProcTimer <= 0) {
            onMoveProcTimer = ON_MOVE_PROC_INTERVAL;
            runItemProcs('onMove', player.x, player.y, null);
        }

        // Hazards: tick lifetime, fade, apply status to anything standing in them.
        hazards = hazards.filter((hz) => {
            hz.remaining -= dt;
            hz.g.alpha = Math.max(0, (hz.remaining / hz.lifetime) * 0.28);
            if (hz.remaining <= 0) {
                hz.g.destroy();
                return false;
            }
            for (const e of enemies) {
                if (Math.hypot(e.x - hz.x, e.y - hz.y) <= hz.radius + e.radius) {
                    applyStatus(e, { status: hz.status, magnitude: hz.magnitude, duration: hz.statusDuration });
                    if (deepAttunement) applyStatus(e, { status: 'poison', magnitude: deepAttunement.amount, duration: 3 * buffDurationMult });
                }
            }
            return true;
        });

        // Auras: on each aura's own cadence, refresh a status on everything nearby.
        auraConfigs.forEach((cfg: AuraConfig, i) => {
            auraTimers[i] -= dt;
            if (auraTimers[i] > 0) return;
            auraTimers[i] = cfg.tickInterval;
            for (const e of enemies) {
                if (Math.hypot(e.x - player.x, e.y - player.y) <= cfg.radius) {
                    applyStatus(e, { status: cfg.status, magnitude: cfg.magnitude, duration: cfg.duration });
                    if (deepAttunement) applyStatus(e, { status: 'poison', magnitude: deepAttunement.amount, duration: 3 * buffDurationMult });
                }
            }
        });
    }

    // ---------------------------------------------------------------- simulation step

    function stepEnemy(e: EnemyEntity, dt: number) {
        // Status effects: decay, resolve speed/damage modifiers, tick DOTs.
        let speedMult = 1;
        let shockMult = 1;
        let stunned = false;
        e.statuses = e.statuses.filter((s) => {
            s.remaining -= dt;
            if (s.status === 'slow') speedMult = Math.min(speedMult, 1 - s.magnitude);
            // Bosses stagger instead of freezing, or fast stun builds would lock them out of the fight.
            if (s.status === 'stun') e.isBoss ? (speedMult *= 0.4) : (stunned = true);
            if (s.status === 'shock') shockMult = Math.max(shockMult, 1 + s.magnitude);
            if (s.status === 'burn' || s.status === 'poison') {
                s.tickTimer -= dt;
                if (s.tickTimer <= 0) {
                    s.tickTimer += 0.5;
                    const dotElement: Element = s.status === 'burn' ? 'fire' : 'poison';
                    damageEnemy(e, s.magnitude * 0.5 * elementAmp(dotElement) * elementalDamageMult, false, 'dot', dotElement);
                }
            }
            return s.remaining > 0;
        });
        if (e.dead) return; // a DOT tick above may have just killed it
        e.shockMult = shockMult;
        e.appear = Math.min(1, e.appear + dt * 5);

        if (stunned) {
            if (e.brain.isAttacking()) e.brain.cancel(0.25);
            e.moving = 0;
        } else {
            e.brain.update(dt, e.speed * speedMult, e.world);
        }
        if (e.dead) return; // thorns can kill an attacker mid-swing

        e.x += e.kx * dt;
        e.y += e.ky * dt;
        const decay = Math.exp(-FEEL.knockDecay * dt);
        e.kx *= decay;
        e.ky *= decay;
        // Hit hard enough, it goes over the edge instead of stopping at it.
        const flying = !e.isBoss && (e.brain.isCharging() || Math.hypot(e.kx, e.ky) > FEEL.pitFallSpeed);
        if (flying && columns.some((c) => c.pit && Math.hypot(e.x - c.x, e.y - c.y) < c.radius)) {
            floatingText(e.x, e.y, 'BYE!', 0xfbbf24);
            killEnemy(e, true);
            return;
        }
        collide(e, e.radius, flying ? columns.filter((c) => !c.pit) : columns);
    }

    /** Soft push-apart so a crowd surrounds you instead of stacking into one blob. */
    function separateEnemies(dt: number) {
        const k = Math.min(1, dt * 9);
        for (let i = 0; i < enemies.length; i++) {
            const a = enemies[i];
            for (let j = i + 1; j < enemies.length; j++) {
                const b = enemies[j];
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const min = (a.radius + b.radius) * 1.15;
                const d2 = dx * dx + dy * dy;
                if (d2 >= min * min) continue;
                const d = Math.sqrt(d2) || 0.01;
                const push = ((min - d) / d) * k * 0.5;
                const wa = a.isBoss ? 0 : b.isBoss ? 2 : 1;
                const wb = b.isBoss ? 0 : a.isBoss ? 2 : 1;
                a.x -= dx * push * wa;
                a.y -= dy * push * wa;
                b.x += dx * push * wb;
                b.y += dy * push * wb;
            }
        }
    }

    function stepProjectiles(dt: number) {
        projectiles = projectiles.filter((p) => {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.life -= dt;
            const gone = () => {
                p.g.destroy({ children: true });
                return false;
            };
            if (p.life <= 0 || outsideArena(p)) return gone();
            place(p.g, p.x, p.y, 20);
            const len = Math.hypot(p.vx, p.vy) || 1;
            for (const e of enemies) {
                if (p.hitIds.has(e)) continue;
                if (Math.hypot(e.x - p.x, e.y - p.y) > e.radius + 8) continue;
                p.hitIds.add(e);
                damageEnemy(e, p.damage, p.crit, p.source, p.element, p.wildConverted, p.source === 'weapon' ? 70 : 0);
                if (p.source === 'weapon') {
                    gainSlam(FEEL.slam.perHit);
                    if (lingeringEcho && Math.random() < lingeringEcho.amount) damageEnemy(e, p.damage, p.crit, p.source, p.element, p.wildConverted);
                }
                fx.burst(p.x, p.y, 20, ELEMENT_COLOR[p.element], 4, 200, { x: p.vx / len, y: p.vy / len });
                if (p.splashRadius > 0) {
                    fx.ring(e.x, e.y, p.splashRadius, ELEMENT_COLOR[p.element], 0.25, { fill: true, alpha: 0.35 });
                    for (const other of [...enemies]) {
                        if (other === e || p.hitIds.has(other)) continue;
                        if (Math.hypot(other.x - e.x, other.y - e.y) <= p.splashRadius) {
                            damageEnemy(other, p.damage * 0.6, false, 'proc');
                            p.hitIds.add(other);
                        }
                    }
                }
                p.pierceRemaining -= 1;
                if (p.pierceRemaining <= 0) return gone();
            }
            return true;
        });
    }

    function stepBolts(dt: number) {
        bolts = bolts.filter((b) => {
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            b.life -= dt;
            let done = b.life <= 0 || outsideArena(b);
            if (!done && insideColumn(b, columns)) {
                fx.burst(b.x, b.y, 20, look.danger, 4, 150);
                done = true;
            }
            if (!done && Math.hypot(b.x - player.x, b.y - player.y) <= FEEL.playerRadius + 6) {
                const passThrough = dash.iframes > 0 || player.invuln > 0;
                hurtPlayer(b.from.damage * b.damageMult, b.from);
                done = !passThrough;
            }
            if (done) {
                b.g.destroy({ children: true });
                return false;
            }
            place(b.g, b.x, b.y, 20);
            return true;
        });
    }

    const overPit = (p: Vec) => columns.some((c) => c.pit && Math.hypot(p.x - c.x, p.y - c.y) < c.radius + FEEL.playerRadius);

    function stepPlayer(dt: number): boolean {
        const dir = input.moveDir(player, camera);
        const isMoving = dir.x !== 0 || dir.y !== 0;
        tryDash(dir);
        trySlam();

        if (dash.charges < FEEL.dash.charges) {
            dash.recharge -= dt;
            if (dash.recharge <= 0) {
                dash.charges += 1;
                dash.recharge = dash.charges < FEEL.dash.charges ? FEEL.dash.recharge : 0;
                reportAbilities();
            }
        }
        if (dash.iframes > 0) dash.iframes -= dt;
        if (player.invuln > 0) player.invuln -= dt;

        if (slamRaise > 0) {
            slamRaise -= dt;
            player.vx *= Math.exp(-14 * dt);
            player.vy *= Math.exp(-14 * dt);
            hero.setSlam(1 - Math.max(0, slamRaise) / FEEL.slam.raise);
            if (slamRaise <= 0) {
                hero.setSlam(0);
                landSlam();
            }
        } else if (dash.time > 0) {
            dash.time -= dt;
            player.vx = dash.x * FEEL.dash.speed;
            player.vy = dash.y * FEEL.dash.speed;
            fx.burst(player.x, player.y, 14, 0xe2e8f0, 2, 50);
            // A dash that would end over a pit carries on to the far side.
            if (dash.time <= 0 && overPit(player)) {
                dash.time = 0.001;
                dash.iframes = Math.max(dash.iframes, FEEL.dash.grace);
            }
            if (dash.time <= 0) {
                player.vx = dir.x * stats.moveSpeed;
                player.vy = dir.y * stats.moveSpeed;
            }
        } else {
            const f = 1 - Math.exp(-FEEL.accel * dt);
            player.vx += (dir.x * stats.moveSpeed - player.vx) * f;
            player.vy += (dir.y * stats.moveSpeed - player.vy) * f;
        }
        player.x += player.vx * dt;
        player.y += player.vy * dt;
        collide(player, FEEL.playerRadius, dash.time > 0 ? columns.filter((c) => !c.pit) : columns);
        playerVel.x = player.vx;
        playerVel.y = player.vy;
        if (isMoving && dash.time <= 0) player.facing = dir;
        return isMoving;
    }

    function stepBuffs(dt: number) {
        elementBoosts = elementBoosts.filter((b) => {
            b.remaining -= dt;
            if (b.remaining <= 0 && tickTock && Math.random() < tickTock.amount) b.remaining = b.duration; // Zoomies: Tick Tock
            return b.remaining > 0;
        });

        // Regen: base stat + Overgrowth (scales up the lower HP is) + Faded Scars (scales with kills landed this floor).
        let effectiveRegen = stats.regen;
        if (overgrowth) effectiveRegen += overgrowth.amount * (1 - player.hp / Math.max(1, player.maxHp));
        if (fadedScars) effectiveRegen += fadedScars.amount * kills;
        if (effectiveRegen > 0 && player.hp < player.maxHp) healPlayer(effectiveRegen * dt);

        // Hard Pass: Measured Recovery — a burst of extra regen after being hit, independent of the base regen stat.
        regenBursts = regenBursts.filter((burst) => {
            healPlayer(burst.perSec * dt);
            burst.remaining -= dt;
            return burst.remaining > 0;
        });

        if (encoreRemaining > 0) {
            encoreRemaining -= dt;
            if (encoreRemaining <= 0) encoreStacks = 0;
        }
        if (dodgeReflexRemaining > 0) dodgeReflexRemaining -= dt;
    }

    function stepCombat(dt: number, isMoving: boolean) {
        const enemyDt = bulletTime > 0 ? dt * FEEL.perfect.slow : dt;
        if (attackGap > 0) attackGap -= enemyDt;
        stepSpawns(enemyDt);
        stepPassives(dt, isMoving);

        for (const e of [...enemies]) {
            if (!e.dead) stepEnemy(e, enemyDt);
        }
        separateEnemies(enemyDt);

        weapons.forEach((weapon, i) => {
            weaponCooldowns[i] = Math.max(0, weaponCooldowns[i] - dt);
            if (weaponCooldowns[i] > 0 || dash.time > 0 || slamRaise > 0) return;
            const steadyRecallBonus = steadyRecall ? Math.min(steadyRecall.amount2, steadyRecall.amount * kills) : 0;
            const interval = 1 / Math.max(0.2, 1 + stats.fireRate + steadyRecallBonus);
            const fired = weapon.role === 'ranged' ? fireRanged(weapon) : fireMelee(weapon, interval);
            if (fired) weaponCooldowns[i] = interval;
        });

        stepProjectiles(dt);
        stepBolts(enemyDt);
    }

    function step(dt: number) {
        if (bulletTime > 0) bulletTime -= dt;
        if (phase === 'dead') {
            stepBolts(dt);
            return;
        }
        elapsedSeconds += dt;
        stepBuffs(dt);
        const isMoving = stepPlayer(dt);

        if (phase === 'combat') {
            stepCombat(dt, isMoving);
            // `phase` may have flipped to 'dead' inside stepCombat; TS can't see that through the calls.
            if ((phase as string) === 'dead') return;
            if (enemies.length === 0 && arrivals.length === 0 && spawnQueue.length === 0) {
                phase = 'looting';
                spawnFloorLoot(floor);
            }
        } else {
            stepProjectiles(dt);
            stepBolts(dt);
            if (phase === 'looting') {
                if (stepLoot(dt)) {
                    if (stats.floorHealPct > 0) healPlayer(player.maxHp * stats.floorHealPct);
                    runItemProcs('onFloorClear', player.x, player.y, null);
                    opts.onFloorCleared(floor, lastFloorLoot);
                    beginPillarChoiceOrTransition();
                }
            } else if (phase === 'pillars') {
                stepPillars(dt);
            } else if (phase === 'transition') {
                transitionTimer -= dt;
                if (transitionTimer <= 0) nextFloor();
            }
        }
    }

    // ---------------------------------------------------------------- presentation

    function present(real: number, sim: number) {
        if (opts.look() !== look.id) swapLook(opts.look());
        // Columns grow in at the start of a floor and sink on the way out.
        const target = phase === 'transition' ? 0 : 1;
        if (columnRise !== target) {
            columnRise = target > columnRise ? Math.min(1, columnRise + real * 2.4) : Math.max(0, columnRise - real * 2.4);
            columnViews.forEach((v) => v?.setRise(target === 1 ? easeOutBack(columnRise) : columnRise));
        }

        // A column between you and the camera goes see-through instead of hiding you.
        const me = project(player.x, player.y);
        columnViews.forEach((v, i) => {
            if (!v) return;
            const c = project(columns[i].x, columns[i].y);
            const hides = c.y > me.y && c.y - me.y < 135 && Math.abs(c.x - me.x) < columns[i].radius + 22;
            v.root.alpha += ((hides ? 0.35 : 1) - v.root.alpha) * Math.min(1, real * 12);
        });

        place(hero.root, player.x, player.y);
        // Blink while invulnerable after a hit, so "why didn't that hurt" is never a question.
        hero.root.alpha = player.invuln > 0 && dash.iframes <= 0 && Math.floor(player.invuln * 14) % 2 === 0 ? 0.45 : 1;
        const speed = Math.hypot(player.vx, player.vy);
        hero.update({ facing: player.facing, moving: Math.min(1, speed / stats.moveSpeed), windup: 0, hp: 1, tint: 0xffffff, z: slamRaise > 0 ? (1 - slamRaise / FEEL.slam.raise) * 46 : 0 }, sim);
        auraRings.forEach((g) => g.position.set(player.x, player.y));

        const enemySim = bulletTime > 0 ? sim * FEEL.perfect.slow : sim;
        for (const e of enemies) {
            place(e.view.root, e.x, e.y);
            e.view.root.scale.set(easeOutBack(e.appear));
            e.view.update({ facing: e.facing, moving: e.moving, windup: e.windup, hp: e.hp / e.maxHp, tint: statusTint(e), z: 0 }, enemySim);
        }

        fx.update(phase === 'dead' ? real * 0.6 : real);
        // Lead the camera slightly into movement: you see more of where you're going.
        camera.update(player.x + player.vx * 0.12, player.y + player.vy * 0.12, real);

        const glows: GlowPoint[] = [
            ...projectiles.map((p) => ({ x: p.x, y: p.y, z: 34, color: ELEMENT_COLOR[p.element], radius: 210, power: 1.3 })),
            ...bolts.map((b) => ({ x: b.x, y: b.y, z: 34, color: look.danger, radius: 190, power: 1.3 })),
            ...lootOrbs.filter((o) => o.flight > 0).map((o) => ({ x: o.x, y: o.y, z: 45, color: o.color, radius: 190, power: 1.1 })),
            ...pillarPicks.map((p) => ({ x: p.x, y: p.y, z: 90, color: p.def.color, radius: 420, power: 1.8 * Math.max(0, p.rise) })),
        ];
        const lean = Math.min(1, columnRise);
        look.update({
            dt: sim > 0 ? real : real * 0.15,
            camera: camera.center(),
            hero: { x: player.x, y: player.y, z: slamRaise > 0 ? (1 - slamRaise / FEEL.slam.raise) * 46 : 0, visible: hero.root.visible },
            glows,
            occluders: [
                ...columns.flatMap((c, i) => (columnViews[i] ? [{ x: c.x, y: c.y, radius: c.radius, height: columnViews[i].height * lean }] : [])),
                ...pillarPicks.map((p) => ({ x: p.x, y: p.y, radius: 34, height: 150 * Math.max(0, p.rise) })),
                ...enemies.map((e) => ({ x: e.x, y: e.y, radius: e.radius * 0.8, height: e.radius * 2.1 })),
            ],
            pits: columns.filter((c) => c.pit),
            pitOpen: lean,
        });
    }

    const tick = (ticker: Ticker) => {
        // Clamp so a dropped frame slows the game rather than teleporting things.
        const real = Math.min(ticker.deltaMS / 1000, 0.05);
        if (freezeSpacing > 0) freezeSpacing -= real;
        let sim = real;
        if (freeze > 0) {
            freeze -= real;
            sim = 0;
        } else if (slowmo > 0) {
            slowmo -= real;
            sim = real * 0.25;
        }
        if (sim > 0) step(sim);
        present(real, sim);
        if (phase === 'dead') {
            deathTimer -= real;
            if (deathTimer <= 0) {
                app.ticker.remove(tick);
                opts.onDeath(floor, elapsedSeconds, totalKills, bossKills);
            }
        }
    };

    opts.onFloorChange(floor, isBossFloor(floor));
    reportHp();
    reportAbilities();
    startFloor();
    camera.snap(player.x, player.y);
    app.ticker.add(tick);

    return {
        destroy() {
            app.ticker.remove(tick);
            input.destroy();
            camera.destroy();
            for (const e of enemies) e.brain.destroy();
            fx.destroy();
            world.destroy({ children: true });
            look.destroy();
        },
        getState(): DungeonRunState {
            return { floor, hp: player.hp, maxHp: player.maxHp, kills, killsNeeded, elapsedSeconds, totalKills, bossKills };
        },
    };
}

function easeOutBack(t: number): number {
    if (t >= 1) return 1;
    const c = 1.7;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}
