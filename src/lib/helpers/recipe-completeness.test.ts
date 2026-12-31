import { describe, expect, it } from 'bun:test';
import { hasEveryIngredient, missingIngredients } from './recipe-completeness';

describe('hasEveryIngredient', () => {
    it('is true for a recipe with nothing noted as missing', () => {
        expect(hasEveryIngredient({})).toBe(true);
        expect(hasEveryIngredient({ missingIngredients: [] })).toBe(true);
    });

    it('is false for one that takes something our item data lacks', () => {
        const recipe = { missingIngredients: [{ name: 'Blood sac', amount: 50 }] };
        expect(hasEveryIngredient(recipe)).toBe(false);
        expect(missingIngredients(recipe)).toEqual([{ name: 'Blood sac', amount: 50 }]);
    });
});
