import { describe, expect, it } from 'bun:test';
import { findMissingIngredients, type WantedRecipe } from './missing-ingredients';

const fletching = (skillLevel: number) => [{ skillName: 'Fletching', skillLevel }];

const wanted = (level: number, ...ingredients: [string, number][]): WantedRecipe => ({
    levels: fletching(level),
    xp: [],
    ingredients: ingredients.map(([name, amount]) => ({ name, amount, consumed: true, is: (id) => id === name })),
});
const stored = (level: number, ...ingredients: [string, number][]) => ({
    requiredSkills: fletching(level),
    experienceGranted: [],
    ingredients: ingredients.map(([name, amount]) => ({ item: name as never, amount, consumedDuringCreation: true })),
});
const missingNames = (result: ReturnType<typeof findMissingIngredients>) =>
    result.incomplete.map(({ recipeIndex, missing }) => [recipeIndex, missing.map(({ name }) => name)]);

const NOTHING = { incomplete: [], unclear: [], unknown: [] };

describe('findMissingIngredients', () => {
    it('finds the ingredient a recipe lacks', () => {
        const result = findMissingIngredients([stored(92, ['shaft', 15])], [wanted(92, ['tips', 15], ['shaft', 15])]);
        expect(missingNames(result)).toEqual([[0, ['tips']]]);
    });

    it('says nothing about a complete recipe', () => {
        expect(
            findMissingIngredients(
                [stored(1, ['tip', 10], ['feather', 10])],
                [wanted(1, ['feather', 10], ['tip', 10])],
            ),
        ).toMatchObject(NOTHING);
    });

    it("doesn't take a complete recipe for part of a larger one", () => {
        const recipes = [wanted(1, ['tip', 10], ['feather', 10]), wanted(1, ['tip', 10])];
        expect(findMissingIngredients([stored(1, ['tip', 10])], recipes)).toMatchObject(NOTHING);
    });

    it('pairs several incomplete recipes with the ones nothing else matches', () => {
        const recipes = ['white', 'gryphon', 'stymphike'].map((feather) => wanted(1, ['tip', 10], [feather, 10]));
        const result = findMissingIngredients(
            [stored(1, ['tip', 10]), stored(1, ['tip', 10], ['white', 10]), stored(1, ['tip', 10])],
            recipes,
        );
        expect(missingNames(result)).toEqual([
            [0, ['gryphon']],
            [2, ['stymphike']],
        ]);
    });

    it("doesn't guess when a recipe could be part of several", () => {
        const recipes = ['gryphon', 'stymphike', 'white'].map((feather) => wanted(1, ['tip', 10], [feather, 10]));
        const { incomplete, unclear } = findMissingIngredients(
            [stored(1, ['tip', 10]), stored(1, ['tip', 10])],
            recipes,
        );
        expect(incomplete).toEqual([]);
        // Each starts with one the other doesn't, so the two aren't put down to the same feather.
        expect(unclear.map(({ options }) => options.map(([{ name }]) => name))).toEqual([
            ['gryphon', 'stymphike', 'white'],
            ['stymphike', 'white', 'gryphon'],
        ]);
    });

    it('takes a recipe the wiki lists twice as one', () => {
        const recipe = () => wanted(74, ['synapse', 1], ['bow', 1]);
        expect(missingNames(findMissingIngredients([stored(74, ['bow', 1])], [recipe(), recipe()]))).toEqual([
            [0, ['synapse']],
        ]);
    });

    it('says which recipe each one is, going by its XP when several take the same', () => {
        const gives = (experienceAmount: number) => [{ skillName: 'Fletching', experienceAmount }];
        const recipes = [10, 2000].map((amount) => ({ ...wanted(1, ['logs', 1]), xp: gives(amount) }));
        const cutOff = { ...stored(1, ['logs', 1]), experienceGranted: gives(2) };
        expect(findMissingIngredients([cutOff], recipes).matches).toEqual([{ recipeIndex: 0, recipe: recipes[1] }]);
    });

    it.each([
        ['other levels', stored(50, ['shaft', 15])],
        ['another amount', stored(92, ['shaft', 1])],
        ["an ingredient the wiki's doesn't take", stored(92, ['shaft', 15], ['glue', 1])],
    ])('leaves alone a recipe with %s', (_, spec) => {
        expect(findMissingIngredients([spec], [wanted(92, ['tips', 15], ['shaft', 15])])).toMatchObject({
            ...NOTHING,
            unknown: [0],
        });
    });
});
