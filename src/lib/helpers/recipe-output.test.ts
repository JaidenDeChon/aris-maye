import { describe, expect, it } from 'bun:test';
import { describeOutput, isOutputAmount, outputAmount, parseDoses } from './recipe-output';

describe('isOutputAmount', () => {
    it('accepts any number above zero', () => {
        for (const amount of [15, 1, 0.75]) expect(isOutputAmount(amount)).toBe(true);
    });

    it('rejects everything else', () => {
        for (const amount of [0, -5, NaN, Infinity, '15', null, undefined]) {
            expect(isOutputAmount(amount)).toBe(false);
        }
    });
});

describe('outputAmount', () => {
    it('reads the stored amount', () => {
        expect(outputAmount({ outputAmount: 15 })).toBe(15);
        expect(outputAmount({ outputAmount: 0.75 })).toBe(0.75);
    });

    it('counts a recipe with no usable amount as making one', () => {
        for (const spec of [null, undefined, {}, { outputAmount: 0 }, { outputAmount: NaN }]) {
            expect(outputAmount(spec)).toBe(1);
        }
    });
});

describe('parseDoses', () => {
    it('splits a potion from its doses', () => {
        expect(parseDoses('Prayer potion(3)')).toEqual({ potion: 'prayer potion', doses: 3 });
        expect(parseDoses('Prayer potion (3)')).toEqual({ potion: 'prayer potion', doses: 3 });
    });

    it('ignores names that do not end in a number', () => {
        for (const name of ['Bronze arrow', 'Bronze arrow(p)', 'Ranarr potion (unf)', 'Vial(0)']) {
            expect(parseDoses(name)).toBeNull();
        }
    });
});

describe('describeOutput', () => {
    it('says nothing when a recipe makes one', () => expect(describeOutput('Prayer potion(3)', 1)).toBeNull());
    it('gives the batch', () => expect(describeOutput('Bronze arrow', 15)).toBe('This recipe makes 15.'));

    it('explains part of a potion in doses', () => {
        expect(describeOutput('Prayer potion(4)', 0.75)).toBe(
            'This recipe makes 3 doses, which is 0.75 of a 4-dose potion.',
        );
        expect(describeOutput('Extended antifire(4)', 0.25)).toBe(
            'This recipe makes 1 dose, which is 0.25 of a 4-dose potion.',
        );
    });
});
