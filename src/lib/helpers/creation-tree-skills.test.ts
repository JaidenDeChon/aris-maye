import { describe, expect, it } from 'bun:test';
import { computeTreeMinSkills } from './creation-tree-skills';

const level = (skillName: string, skillLevel: number) => ({ skillName, skillLevel });
const takes = (...items: string[]) =>
    items.map((item) => ({ item: item as never, amount: 1, consumedDuringCreation: true }));

describe('computeTreeMinSkills', () => {
    it("adds each ingredient's levels to the recipe's own, keeping the highest", () => {
        const { levels } = computeTreeMinSkills(
            new Map([
                ['dart', [{ requiredSkills: [level('Fletching', 10)], ingredients: takes('tip') }]],
                ['tip', [{ requiredSkills: [level('Smithing', 4), level('Fletching', 2)], ingredients: takes('bar') }]],
                ['bar', [{ requiredSkills: [level('Smithing', 1)] }]],
            ]),
        );
        expect(levels.get('dart')).toEqual([{ fletching: 10, smithing: 4 }]);
    });

    it('asks only for the lowest level when an ingredient can be made in several ways', () => {
        const { levels } = computeTreeMinSkills(
            new Map([
                ['meal', [{ ingredients: takes('fish') }]],
                [
                    'fish',
                    [
                        { requiredSkills: [level('Cooking', 30), level('Fishing', 20)] },
                        { requiredSkills: [level('Cooking', 5)] },
                    ],
                ],
            ]),
        );
        expect(levels.get('meal')).toEqual([{ cooking: 5 }]);
    });

    it('gives null for a recipe that needs no skill', () => {
        const { levels } = computeTreeMinSkills(new Map([['dough', [{ ingredients: takes('flour') }]]]));
        expect(levels.get('dough')).toEqual([null]);
    });

    it('cuts and counts a recipe that contains itself', () => {
        const { levels, cycles } = computeTreeMinSkills(
            new Map([
                ['a', [{ requiredSkills: [level('Magic', 3)], ingredients: takes('b') }]],
                ['b', [{ requiredSkills: [level('Magic', 7)], ingredients: takes('a') }]],
            ]),
        );
        expect(cycles).toBe(1);
        expect(levels.get('a')).toEqual([{ magic: 7 }]);
    });
});
