/**
 * What a build looks like. Boils equipped weapons, Rhunes and this run's
 * Pillars down to a few colors and elements the art direction can wear.
 * Cosmetic only.
 */
import { ELEMENT_COLOR, type Element, type RhuneDef, type StatusType } from '../data/types.ts';
import type { PillarDef } from '../data/pillars.ts';
import type { Essence } from '../view/look.ts';

const STATUS_ELEMENT: Partial<Record<StatusType, Element>> = { burn: 'fire', slow: 'ice', shock: 'lightning', poison: 'poison', stun: 'lightning' };
const PLAIN_LIGHT = 0xffdfae;
const PLAIN_RHUNE = 0xb79bff;

function rhuneElement(def: RhuneDef): Element | null {
    const e = def.effect as { element?: Element; status?: StatusType };
    return e.element ?? (e.status && STATUS_ELEMENT[e.status]) ?? null;
}

export function buildEssence(weapons: { element: Element }[], rhunes: { def: RhuneDef }[], pillars: PillarDef[] = []): Essence {
    const elements = [...weapons.map((w) => w.element), ...rhunes.map((r) => rhuneElement(r.def))].filter((e): e is Element => e !== null && e !== 'physical');
    const colors = [
        ...elements.map((e) => ELEMENT_COLOR[e]),
        ...rhunes.filter((r) => rhuneElement(r.def) === null).map(() => PLAIN_RHUNE),
        ...pillars.map((p) => p.color),
    ];
    // The latest few win: averaging a whole long run together would only ever give white.
    return { colors: colors.length > 0 ? colors.slice(-3) : [PLAIN_LIGHT], elements };
}
