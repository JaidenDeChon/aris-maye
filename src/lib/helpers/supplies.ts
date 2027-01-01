import type { BankItemEntry } from '#lib/stores/bank-items-store.ts';

/** Adds supplies to the ones a character has. An item they already have goes up by the new amount. */
export function addSupplies(saved: BankItemEntry[], added: BankItemEntry[]): BankItemEntry[] {
    const extra = new Map(added.map(({ id, quantity }) => [Number(id), quantity]));
    const savedIds = new Set(saved.map(({ id }) => Number(id)));
    return [
        ...saved.map((entry) => ({ ...entry, quantity: entry.quantity + (extra.get(Number(entry.id)) ?? 0) })),
        ...added.filter(({ id }) => !savedIds.has(Number(id))),
    ];
}
