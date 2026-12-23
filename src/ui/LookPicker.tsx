/** Art-direction switcher for the mock-up phase. Keys 1/2/3 do the same; works mid-fight. */
import { useEffect } from 'react';
import { LOOKS } from '../game/view/look.ts';
import { setLook, useStore } from '../state/store.ts';

export default function LookPicker() {
    const current = useStore((s) => s.look);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
            const pick = LOOKS[Number(e.key) - 1];
            if (pick) setLook(pick.id);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
    return (
        <div className="pointer-events-auto absolute bottom-4 left-4 flex flex-col gap-1 pb-safe-bottom">
            {LOOKS.map((l, i) => (
                <button
                    key={l.id}
                    type="button"
                    tabIndex={-1}
                    title={l.pitch}
                    onClick={() => setLook(l.id)}
                    className={`rounded-lg px-3 py-1.5 text-left text-xs font-bold transition-transform active:scale-95 ${
                        l.id === current ? 'bg-white/90 text-black' : 'bg-black/50 text-white/70'
                    }`}
                >
                    <span className="mr-2 opacity-50">{i + 1}</span>
                    {l.name}
                </button>
            ))}
        </div>
    );
}
