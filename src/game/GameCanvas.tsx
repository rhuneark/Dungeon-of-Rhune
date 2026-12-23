/**
 * React ↔ Pixi boundary. React owns WHEN the game exists (mount/unmount with
 * the 'playing' phase) and WHICH sub-scene is active (hub vs dungeon, via
 * store.location). No React state flows in per-frame — game → UI
 * communication goes through the store.
 *
 * Re-keying the effect on `location` recreates the whole Pixi Application on
 * every hub<->dungeon transition — the same StrictMode-safe teardown pattern
 * the template already uses for menu<->playing, just applied one level
 * deeper. Transitions happen a few times per session, not per frame, so the
 * WebGL context churn is cheap relative to the simplicity it buys.
 */
import { useEffect, useRef } from 'react';
import type { Application } from 'pixi.js';
import { createPixiApp } from './pixiApp.ts';
import { createStage, type Stage } from './stage.ts';
import { createHubScene } from './scenes/hubScene.ts';
import { createDungeonScene } from './scenes/dungeonScene.ts';
import type { Scene } from './stage.ts';
import { store, useStore, type AppState } from '../state/store.ts';
import { buildEssence } from './systems/essence.ts';
import { aggregateStats } from './systems/inventory.ts';
import {
    dungeonSceneRef,
    onCurrencyEarned,
    onDeath,
    onFloorCleared,
    onPillarChosen,
    onRunAbilityChange,
    onRunBossHpChange,
    onRunFloorChange,
    onRunHpChange,
    onRunHurt,
    onRunKillsChange,
} from './dungeonController.ts';

/** Changing look rebuilds the hub, but a live run restyles itself in place. */
const lookKey = (s: AppState) => (s.location === 'hub' ? s.look : null);

function mountSceneFor(location: 'hub' | 'dungeon', app: Application, stage: Stage): Scene {
    if (location === 'hub') {
        const { save, look } = store.get();
        const { weapons, rhunes } = aggregateStats(save);
        return createHubScene(app, stage, {
            look,
            essence: buildEssence(weapons, rhunes),
            onOpenChest: () => store.patch({ invTab: 'chest', panel: 'inventory' }),
            onOpenPillars: () => store.patch({ panel: 'build' }),
            onOpenPortal: () => store.patch({ panel: 'portal' }),
            onOpenBlacksmith: () => store.patch({ panel: 'blacksmith' }),
            onOpenMerchant: () => store.patch({ panel: 'merchant' }),
            onOpenQuestBoard: () => store.patch({ panel: 'quests' }),
            onEnterDungeon: () => store.patch({ panel: 'tierSelect' }),
        });
    }

    const { save } = store.get();
    const { stats, weapons, rhunes, procAffixes, skillTree } = aggregateStats(save);
    const dungeon = createDungeonScene(app, stage, {
        look: () => store.get().look,
        tier: save.selectedTier,
        stats,
        weapons,
        rhunes,
        procAffixes,
        skillTree,
        onHpChange: onRunHpChange,
        onHurt: onRunHurt,
        onAbilityChange: onRunAbilityChange,
        onFloorChange: onRunFloorChange,
        onKillsChange: onRunKillsChange,
        onBossHpChange: onRunBossHpChange,
        onFloorCleared,
        onDeath,
        onCurrencyEarned,
        onPillarChosen,
    });
    dungeonSceneRef.current = dungeon;
    return dungeon;
}

function isFrozen(s: AppState): boolean {
    return s.paused || (s.location === 'dungeon' && s.panel !== null);
}

export default function GameCanvas() {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const appRef = useRef<Application | null>(null);
    // Host pause, or a panel opened mid-run (checking your bag shouldn't get you killed).
    const paused = useStore(isFrozen);
    const location = useStore((s) => s.location);
    const hubLook = useStore(lookKey);

    useEffect(() => {
        let disposed = false;
        let scene: Scene | null = null;
        let stage: Stage | null = null;
        (async () => {
            const app = await createPixiApp(hostRef.current!);
            if (disposed) {
                app.destroy({ removeView: true }, { children: true });
                return;
            }
            appRef.current = app;
            stage = createStage(app);
            scene = mountSceneFor(location, app, stage);
            if (isFrozen(store.get())) app.ticker.stop();
        })();
        return () => {
            disposed = true;
            dungeonSceneRef.current = null;
            try { scene?.destroy(); } catch { /* scene already torn down */ }
            try { stage?.destroy(); } catch { /* stage already torn down */ }
            if (appRef.current) {
                appRef.current.destroy({ removeView: true }, { children: true });
                appRef.current = null;
            }
        };
    }, [location, hubLook]);

    // Pause/resume → freeze/unfreeze the whole ticker.
    useEffect(() => {
        const app = appRef.current;
        if (!app) return;
        if (paused) app.ticker.stop();
        else app.ticker.start();
    }, [paused, location, hubLook]);

    return <div ref={hostRef} className="absolute inset-0" />;
}
