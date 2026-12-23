/**
 * The hub: a small round camp you walk around between runs. Seven stations
 * sit on a ring with the Dungeon Entrance dead ahead. Tap any station from
 * anywhere, or walk up and interact (E) — both do the same thing.
 *
 * Layout is authored in SCREEN offsets from the middle and unprojected, so
 * "left/right/up" below mean what they look like in the isometric view.
 */
import { Circle, Container, Graphics, Text, type Application, type Ticker } from 'pixi.js';
import { pushOut } from '../combat/arena.ts';
import type { Stage, Scene } from '../stage.ts';
import { createCamera } from '../camera.ts';
import { consumeAction, createInputTracker } from '../input.ts';
import { depthOf, project, unproject, type Vec } from '../view/iso.ts';
import { WORLD_LABEL } from '../view/lit/world.ts';
import { createLook, type Essence, type LookId, type PropView, type StationKind } from '../view/look.ts';

export interface HubSceneOptions {
    look: LookId;
    essence: Essence;
    onOpenChest(): void;
    onOpenPillars(): void;
    onOpenPortal(): void;
    onOpenBlacksmith(): void;
    onOpenMerchant(): void;
    onOpenQuestBoard(): void;
    onEnterDungeon(): void;
}

interface StationDef {
    kind: StationKind;
    label: string;
    /** Screen-space offset from the hub's center. */
    dx: number;
    dy: number;
    color: number;
    onInteract: () => void;
}

const HUB_RADIUS = 760;
const HUB_CENTER: Vec = { x: 750, y: 750 };
const MOVE_SPEED = 330;
const STATION_RADIUS = 62;
const REACH = 165;

export function createHubScene(app: Application, stage: Stage, opts: HubSceneOptions): Scene {
    const look = createLook(opts.look, app.renderer);
    look.setEssence(opts.essence);
    const world = new Container();
    world.label = WORLD_LABEL;
    const actors = new Container();
    actors.sortableChildren = true;
    const labels = new Container();
    const backdrop = new Graphics().rect(-6000, -6000, 12000, 12000).fill(look.background);
    world.addChild(backdrop, look.hubFloor(HUB_RADIUS, HUB_CENTER), actors, labels);
    stage.root.addChild(world);

    const input = createInputTracker(app);
    const camera = createCamera(stage, world, { zoom: 1.14, anchor: { x: HUB_CENTER.x - 45, y: HUB_CENTER.y - 45 }, anchorPull: 0.65 });

    const stations: StationDef[] = [
        { kind: 'dungeon', label: 'Enter Dungeon', dx: 0, dy: -270, color: 0xef4444, onInteract: opts.onEnterDungeon },
        { kind: 'pillars', label: 'Pillars (Skills)', dx: -360, dy: -185, color: 0x818cf8, onInteract: opts.onOpenPillars },
        { kind: 'portal', label: 'Multiplayer Portal', dx: 360, dy: -185, color: 0x64748b, onInteract: opts.onOpenPortal },
        { kind: 'chest', label: 'Chest', dx: -540, dy: 20, color: 0xd97706, onInteract: opts.onOpenChest },
        { kind: 'questboard', label: 'Quest Board', dx: 540, dy: 20, color: 0xca8a04, onInteract: opts.onOpenQuestBoard },
        { kind: 'merchant', label: 'Merchant', dx: -300, dy: 200, color: 0x16a34a, onInteract: opts.onOpenMerchant },
        { kind: 'blacksmith', label: 'Blacksmith', dx: 300, dy: 200, color: 0x7c3aed, onInteract: opts.onOpenBlacksmith },
    ];

    const nodes = stations.map((station) => {
        const off = unproject(station.dx, station.dy);
        const at = { x: HUB_CENTER.x + off.x, y: HUB_CENTER.y + off.y };
        const p = project(at.x, at.y);
        const view: PropView = look.station(station.kind, station.color);
        view.root.position.set(p.x, p.y);
        view.root.zIndex = depthOf(at.x, at.y);
        view.root.eventMode = 'static';
        view.root.cursor = 'pointer';
        // Generous circle over the silhouette and its label, not just drawn pixels.
        view.root.hitArea = new Circle(0, -30, 125);
        view.root.on('pointertap', station.onInteract);
        actors.addChild(view.root);

        const label = new Text({
            text: station.label,
            style: { fontFamily: look.fontFamily, fill: 0xffffff, fontSize: 18, fontWeight: 'bold', stroke: { color: 0x000000, width: 4 } },
        });
        label.anchor.set(0.5, 0);
        label.position.set(p.x, p.y + 38);
        labels.addChild(label);
        return { station, view, label, x: at.x, y: at.y, radius: STATION_RADIUS };
    });

    const hero = look.hero();
    actors.addChild(hero.root);
    const start = unproject(0, 60);
    const player = { x: HUB_CENTER.x + start.x, y: HUB_CENTER.y + start.y, vx: 0, vy: 0, facing: { x: -0.7, y: -0.7 } as Vec };
    camera.snap(player.x, player.y);

    let near: (typeof nodes)[number] | null = null;

    const tick = (ticker: Ticker) => {
        const dt = Math.min(ticker.deltaMS / 1000, 0.05);
        const dir = input.moveDir(player, camera);
        const f = 1 - Math.exp(-18 * dt);
        player.vx += (dir.x * MOVE_SPEED - player.vx) * f;
        player.vy += (dir.y * MOVE_SPEED - player.vy) * f;
        player.x += player.vx * dt;
        player.y += player.vy * dt;
        pushOut(player, 17, nodes);
        const dx = player.x - HUB_CENTER.x;
        const dy = player.y - HUB_CENTER.y;
        const out = Math.hypot(dx, dy) / (HUB_RADIUS - 30);
        if (out > 1) {
            player.x = HUB_CENTER.x + dx / out;
            player.y = HUB_CENTER.y + dy / out;
        }
        if (dir.x !== 0 || dir.y !== 0) player.facing = dir;

        let closest: typeof near = null;
        let best = REACH;
        for (const n of nodes) {
            const d = Math.hypot(n.x - player.x, n.y - player.y);
            if (d < best) {
                best = d;
                closest = n;
            }
        }
        if (closest !== near) {
            near?.view.setHighlight(false);
            if (near) near.label.text = near.station.label;
            closest?.view.setHighlight(true);
            if (closest) closest.label.text = `${closest.station.label}  [E]`;
            near = closest;
        }
        if (consumeAction('interact')) near?.station.onInteract();

        const p = project(player.x, player.y);
        hero.root.position.set(p.x, p.y);
        hero.root.zIndex = depthOf(player.x, player.y);
        hero.update({ facing: player.facing, moving: Math.min(1, Math.hypot(player.vx, player.vy) / MOVE_SPEED), windup: 0, hp: 1, tint: 0xffffff, z: 0 }, dt);
        camera.update(player.x, player.y, dt);
        look.update({
            dt,
            camera: camera.center(),
            hero: { ...player, z: 0, visible: true },
            glows: nodes.map((n) => ({ x: n.x + 30, y: n.y + 30, z: 70, color: n.station.color, radius: 260, power: n === near ? 1.6 : 0.9 })),
            occluders: nodes.map((n) => ({ x: n.x, y: n.y, radius: 34, height: n.view.height })),
            pits: [],
            pitOpen: 0,
        });
    };
    app.ticker.add(tick);

    return {
        destroy() {
            app.ticker.remove(tick);
            input.destroy();
            camera.destroy();
            world.destroy({ children: true });
            look.destroy();
        },
    };
}
