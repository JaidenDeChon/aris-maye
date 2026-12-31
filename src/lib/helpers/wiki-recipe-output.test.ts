import { describe, expect, it } from 'bun:test';
import { isPartOfRecipe, matchOutputAmounts, resolveOutputAmount } from './wiki-recipe-output';
import type { GameItemCreationSpecs } from '#lib/models/osrsbox-db-item.ts';

const HERBLORE = ['Herblore'];

describe('resolveOutputAmount', () => {
    it('takes the quantity of the item itself', () => {
        expect(resolveOutputAmount(['Bronze arrow'], [{ name: 'Bronze arrow', quantity: 15 }], ['Fletching'])).toBe(15);
    });

    it('finds the item by its wiki name, whatever the case', () => {
        const outputs = [
            { name: 'Ashes', quantity: 2 },
            { name: 'steel cannonball', quantity: 4 },
        ];
        expect(resolveOutputAmount(['Cannonball', 'Steel cannonball'], outputs, ['Smithing'])).toBe(4);
    });

    it("counts another dose as the share of it the recipe's doses fill", () => {
        const outputs = [{ name: 'Prayer potion(3)', quantity: 1 }];
        const doses = (name: string) => resolveOutputAmount([name], outputs, HERBLORE);
        expect(doses('Prayer potion(4)')).toBe(0.75);
        expect(doses('Prayer potion(3)')).toBe(1);
        expect(doses('Prayer potion(2)')).toBe(1.5);
        expect(doses('Prayer potion(1)')).toBe(3);
    });

    it('knows a potion by its version when the recipe gives no Herblore XP', () => {
        // The apothecary's Strength potion, for a fee.
        const outputs = [{ name: 'Strength potion(4)', quantity: 1 }];
        expect(resolveOutputAmount(['Strength potion(2)'], outputs, [], '2 dose')).toBe(2);
    });

    it('does not pour charges from one piece of jewellery to another', () => {
        expect(
            resolveOutputAmount(['Games necklace(1)'], [{ name: 'Games necklace(8)', quantity: 1 }], ['Magic'], '1'),
        ).toBe(1);
    });

    it('takes a lone output under another name, but does not guess between several', () => {
        expect(resolveOutputAmount(['Cannonball'], [{ name: 'Steel cannonball', quantity: 4 }], [])).toBe(4);
        const outputs = [
            { name: 'Pie dish', quantity: 1 },
            { name: 'Meat pie', quantity: 2 },
        ];
        expect(resolveOutputAmount(['Stew'], outputs, [])).toBeUndefined();
        expect(resolveOutputAmount(['Stew'], [], [])).toBeUndefined();
    });
});

describe('matchOutputAmounts', () => {
    const spec = (item: string, xp: number, outputAmount?: number): GameItemCreationSpecs => ({
        experienceGranted: [{ skillName: 'Fletching', experienceAmount: xp }],
        requiredSkills: [],
        ingredients: [{ item: item as never, amount: 1, consumedDuringCreation: true }],
        ...(outputAmount === undefined ? {} : { outputAmount }),
    });

    it('gives each stored recipe the amount of the scraped one it matches, in any order', () => {
        const stored = [spec('logs', 5), spec('oak logs', 10)];
        const scraped = [spec('oak logs', 10, 30), spec('logs', 5, 15)];
        expect(matchOutputAmounts(stored, scraped)).toEqual([15, 30]);
    });

    it('uses the amount every recipe agrees on when one no longer matches', () => {
        expect(matchOutputAmounts([spec('repaired', 5)], [spec('a', 5, 15), spec('b', 5, 15)])).toEqual([15]);
    });

    it('leaves a recipe unknown when the scraped ones disagree or are missing', () => {
        expect(matchOutputAmounts([spec('repaired', 5)], [spec('a', 5, 15), spec('b', 10, 30)])).toEqual([undefined]);
        expect(matchOutputAmounts([spec('logs', 5)], [])).toEqual([undefined]);
    });
});

describe('isPartOfRecipe', () => {
    const spec = (items: string[], skillLevel = 48, amount = 1): GameItemCreationSpecs => ({
        experienceGranted: [],
        requiredSkills: [{ skillName: 'Cooking', skillLevel }],
        ingredients: items.map((item) => ({ item: item as never, amount, consumedDuringCreation: true })),
    });

    it('recognises a recipe, with or without all its ingredients', () => {
        expect(isPartOfRecipe(spec(['crab', 'salt']), spec(['salt', 'crab']))).toBe(true);
        expect(isPartOfRecipe(spec([]), spec(['crab']))).toBe(true);
    });

    it('tells apart recipes with other ingredients, amounts or levels', () => {
        expect(isPartOfRecipe(spec(['crab', 'salt']), spec(['crab']))).toBe(false);
        expect(isPartOfRecipe(spec(['crab'], 48, 2), spec(['crab']))).toBe(false);
        expect(isPartOfRecipe(spec([], 21), spec(['crab']))).toBe(false);
    });
});
