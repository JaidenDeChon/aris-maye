import type { BankItemEntry } from '#lib/stores/bank-items-store.ts';

/** An item in a pasted bank. The name is the game's own, for items the site doesn't have. */
export type PastedItem = { id: number; name: string; quantity: number };

/** A line of the paste that isn't an item, with its place in the text, counted from 1. */
export type UnreadableLine = { number: number; text: string };

export type PastedBank = { items: PastedItem[]; unreadable: UnreadableLine[] };

/** The column titles Bank Memory puts on the first line. */
const HEADER = /^item id\s+item name\s+item quantity$/i;

/**
 * An item id, its name and how many. The plugin puts tabs between them, and some apps turn those
 * into spaces on the way, so any gap counts. A name can hold spaces and numbers of its own.
 */
const ITEM_LINE = /^(\d+)\s+(.+?)\s+(\d+)$/;

function parseItem(line: string): PastedItem | null {
    const match = line.match(ITEM_LINE);
    if (!match) return null;
    const [, id, name, quantity] = match;
    const item = { id: Number(id), name, quantity: Number(quantity) };
    return Number.isSafeInteger(item.id) && Number.isSafeInteger(item.quantity) && item.quantity > 0 ? item : null;
}

/**
 * Reads what RuneLite's Bank Memory plugin copies with "Copy item data to clipboard": a line of
 * column titles, then a line for each item with its id, name and quantity.
 *
 * The plugin already leaves out placeholders and bank fillers, and a bank can't hold notes, so every
 * id is the item itself. A bank also has each item only once. If one comes up again, the text was
 * pasted twice, so the last line counts rather than the sum.
 * @see https://github.com/Lazyfaith/runelite-bank-memory-plugin/blob/master/src/main/java/com/bankmemory/util/ClipboardActions.java
 */
export function parseBankMemory(text: string): PastedBank {
    const items = new Map<number, PastedItem>();
    const unreadable: UnreadableLine[] = [];
    text.split(/\r?\n/).forEach((raw, index) => {
        const line = raw.trim();
        if (!line || HEADER.test(line)) return;
        const item = parseItem(line);
        if (item) items.set(item.id, item);
        else unreadable.push({ number: index + 1, text: line });
    });
    return { items: [...items.values()], unreadable };
}

/** What saving a pasted bank would do to the supplies a character already has. */
export type PasteReview = {
    /** The pasted items the site has, which are the ones that can be saved. */
    found: PastedItem[];
    /** The pasted items the site doesn't have. */
    unknown: PastedItem[];
    /** The names of saved supplies that aren't in the paste, so replacing would remove them. */
    removed: string[];
};

/**
 * Compares a pasted bank with the site's items and the supplies already saved.
 * @param names - The name of every item the site has, out of those pasted and saved.
 */
export function reviewPaste(
    pasted: PastedItem[],
    saved: BankItemEntry[],
    names: ReadonlyMap<number, string>,
): PasteReview {
    const found = pasted.filter(({ id }) => names.has(id));
    const kept = new Set(found.map(({ id }) => id));
    return {
        found,
        unknown: pasted.filter(({ id }) => !names.has(id)),
        removed: saved
            .map(({ id }) => Number(id))
            .filter((id) => !kept.has(id))
            .map((id) => names.get(id) ?? `Item ${id}`),
    };
}
