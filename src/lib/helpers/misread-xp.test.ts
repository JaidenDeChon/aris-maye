import { describe, expect, it } from 'bun:test';
import { correctMisreadXp } from './misread-xp';

const xp = (...amounts: [string, number][]) =>
    amounts.map(([skillName, experienceAmount]) => ({ skillName, experienceAmount }));

describe('correctMisreadXp', () => {
    it.each([
        [2, 2000],
        [35, 35000],
        [3, 3107.5],
        [1, 1234567],
    ])('takes a stored %p for the %p the wiki lists', (stored, listed) => {
        expect(correctMisreadXp(xp(['Smithing', stored]), xp(['Smithing', listed]))).toEqual(xp(['Smithing', listed]));
    });

    it('corrects only the skill that was cut off', () => {
        const stored = xp(['Magic', 0], ['Crafting', 2]);
        const listed = xp(['Crafting', 2500], ['Magic', 0]);
        expect(correctMisreadXp(stored, listed)).toEqual(xp(['Magic', 0], ['Crafting', 2500]));
    });

    it.each([
        ['the same amount', xp(['Cooking', 40]), xp(['Cooking', 40])],
        ['an amount that differs for another reason', xp(['Construction', 115]), xp(['Construction', 1140])],
        ['a skill the wiki gives no amount for', xp(['Herblore', 4]), []],
    ])('leaves alone %s', (_, stored, listed) => {
        expect(correctMisreadXp(stored, listed)).toBe(stored);
    });
});
