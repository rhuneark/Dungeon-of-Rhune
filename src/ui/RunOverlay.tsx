/**
 * Everything on screen that belongs to a live run: health and abilities at
 * bottom center (where your eyes already are), boss bar up top, and the
 * full-frame hurt flash. Buttons double as touch controls and key hints.
 * Cooldown motion is CSS — the scene only reports discrete changes.
 */
import type { RunHud } from '../state/store.ts';
import { pressAction, type Action } from '../game/input.ts';

function AbilityButton({ action, name, hint, ready, fill, className = '' }: { action: Action; name: string; hint: string; ready: boolean; fill: number; className?: string }) {
    return (
        <button
            type="button"
            tabIndex={-1}
            // pointerdown, not click: abilities must fire on press.
            onPointerDown={(e) => {
                e.preventDefault();
                pressAction(action);
            }}
            className={`pointer-events-auto relative h-16 w-16 overflow-hidden rounded-2xl border-2 bg-black/60 transition-[transform,border-color] active:scale-90 ${
                ready ? 'border-amber-300 text-white' : 'border-white/15 text-white/50'
            } ${className}`}
        >
            <span className="absolute inset-x-0 bottom-0 bg-amber-400/35 transition-[height] duration-150" style={{ height: `${fill * 100}%` }} />
            <span className="relative block text-sm font-black">{name}</span>
            <span className="relative block text-[10px] font-bold opacity-70">{hint}</span>
        </button>
    );
}

export default function RunOverlay({ run }: { run: RunHud }) {
    const hp = Math.max(0, Math.min(1, run.hp / Math.max(1, run.maxHp)));
    const low = run.maxHp > 0 && hp > 0 && hp <= 0.3;
    const a = run.abilities;
    const slam = a?.slam ?? 0;
    return (
        <>
            {run.hurtCount > 0 && <div key={run.hurtCount} className="hurt-flash absolute inset-0" />}
            {low && <div className="low-hp absolute inset-0" />}

            {run.isBossFloor && run.bossMaxHp > 0 && (
                <div className="absolute inset-x-0 top-5 flex flex-col items-center gap-1">
                    <div className="text-sm font-black uppercase tracking-widest">{run.bossName}</div>
                    <div className="h-3 w-[38%] overflow-hidden rounded-full bg-black/60 ring-1 ring-white/20">
                        <div className="h-full bg-amber-400 transition-[width] duration-150" style={{ width: `${Math.max(0, (run.bossHp / run.bossMaxHp) * 100)}%` }} />
                    </div>
                </div>
            )}

            <div className="absolute inset-x-0 bottom-0 flex items-end justify-center gap-4 p-4 pb-safe-bottom">
                <AbilityButton action="dash" name="Dash" hint="Space" ready={(a?.dashes ?? 0) > 0} fill={a ? a.dashes / a.dashMax : 1} />
                <div className="mb-1 w-64">
                    <div className="mb-1 text-center text-sm font-black tabular-nums">
                        {Math.ceil(run.hp)} <span className="text-white/50">/ {Math.round(run.maxHp)}</span>
                    </div>
                    <div className="relative h-5 overflow-hidden rounded-full bg-black/60 ring-1 ring-white/20">
                        {/* Pale bar lags behind the red one, so you see how much a hit cost. */}
                        <div className="absolute inset-y-0 left-0 bg-white/70 transition-[width] delay-200 duration-500" style={{ width: `${hp * 100}%` }} />
                        <div className="absolute inset-y-0 left-0 bg-red-500 transition-[width] duration-100" style={{ width: `${hp * 100}%` }} />
                    </div>
                </div>
                <AbilityButton action="slam" name="Slam" hint="Q" ready={slam >= 100} fill={slam / 100} className={slam >= 100 ? 'slam-ready' : ''} />
            </div>
        </>
    );
}
