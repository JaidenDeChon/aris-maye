import { describe, expect, it } from 'bun:test';
import { parseBankMemory, reviewPaste } from './bank-memory';

/** Writes items the way Bank Memory's `ClipboardActions` does, line break after the last one included. */
function copiedFromBankMemory(items: [id: number, name: string, quantity: number][], lineBreak = '\n'): string {
    return ['Item id\tItem name\tItem quantity', ...items.map((item) => item.join('\t')), ''].join(lineBreak);
}

const BANK: [number, string, number][] = [
    [995, 'Coins', 2_147_483_647],
    [2434, 'Prayer potion(4)', 120],
    [1515, 'Yew logs', 8_412],
    [13190, '1-month bond', 1],
    [10499, "Ava's accumulator", 1],
];
const ITEMS = BANK.map(([id, name, quantity]) => ({ id, name, quantity }));

describe('parseBankMemory', () => {
    it.each([
        ['Mac and Linux', '\n'],
        ['Windows', '\r\n'],
    ])('reads every item of a bank copied on %s', (_, lineBreak) => {
        expect(parseBankMemory(copiedFromBankMemory(BANK, lineBreak))).toEqual({ items: ITEMS, unreadable: [] });
    });

    it('reads a part of a bank, without the column titles', () => {
        expect(parseBankMemory('1515\tYew logs\t8412')).toEqual({ items: [ITEMS[2]], unreadable: [] });
    });

    it('reads a bank whose tabs became spaces on the way', () => {
        const text = copiedFromBankMemory(BANK).replaceAll('\t', '    ');
        expect(parseBankMemory(text)).toEqual({ items: ITEMS, unreadable: [] });
    });

    it('counts a bank pasted twice once', () => {
        const text = copiedFromBankMemory(BANK);
        expect(parseBankMemory(text + text)).toEqual({ items: ITEMS, unreadable: [] });
    });

    it('reports the lines it cannot read, with their place in the text', () => {
        const text =
            copiedFromBankMemory([BANK[2]]) + '\nmy bank\nYew logs\t5\n1515\tYew logs\t-5\n561\tNature rune\t0\n';
        expect(parseBankMemory(text)).toEqual({
            items: [ITEMS[2]],
            unreadable: [
                { number: 4, text: 'my bank' },
                { number: 5, text: 'Yew logs\t5' },
                { number: 6, text: '1515\tYew logs\t-5' },
                { number: 7, text: '561\tNature rune\t0' },
            ],
        });
    });

    it('finds nothing in an empty bank or other text', () => {
        expect(parseBankMemory('')).toEqual({ items: [], unreadable: [] });
        expect(parseBankMemory(copiedFromBankMemory([]))).toEqual({ items: [], unreadable: [] });
        expect(parseBankMemory('{"bank": []}').items).toEqual([]);
    });
});

describe('reviewPaste', () => {
    const [COINS, POTION, LOGS] = ITEMS;
    const names = new Map([COINS, LOGS, { id: 561, name: 'Nature rune' }].map(({ id, name }) => [id, name]));

    it('tells items the site has from ones it does not', () => {
        const review = reviewPaste([COINS, POTION, LOGS], [], names);
        expect(review.found).toEqual([COINS, LOGS]);
        expect(review.unknown).toEqual([POTION]);
    });

    it('names the saved supplies that replacing would remove', () => {
        const saved = [LOGS, { id: 561, quantity: 10 }, { id: 99_999, quantity: 1 }];
        expect(reviewPaste([LOGS], saved, names).removed).toEqual(['Nature rune', 'Item 99999']);
    });

    it('counts a saved supply as removed when its pasted line is left out', () => {
        expect(reviewPaste([POTION], [{ id: POTION.id, quantity: 1 }], names).removed).toEqual(['Item 2434']);
    });
});
