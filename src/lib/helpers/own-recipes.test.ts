import { describe, expect, it } from 'bun:test';
import { sortPageRecipes, type PageOwner, type PageRecipe } from './own-recipes';

const recipe = (makes: string, materials: string[], herblore?: number): PageRecipe => ({
    makes: [makes],
    materials,
    levels: herblore ? [{ skillName: 'Herblore', skillLevel: herblore }] : [],
});

const sort = (owner: PageOwner, recipes: PageRecipe[]) => {
    const sorted = sortPageRecipes(owner, recipes, (it) => it);
    const summary = (list: PageRecipe[]) => list.map(({ makes, materials }) => `${makes[0]} < ${materials[0]}`);
    return {
        fromScratch: summary(sorted.fromScratch),
        fromHalfMade: summary(sorted.fromHalfMade),
        others: summary(sorted.others),
    };
};

/** Sanfew serum's page, for two of its four doses. */
const SANFEW_LEVEL = 65;
const SANFEW_PAGE = [
    ...[3, 4].map((dose) => recipe(`Mixture - step 1(${dose})`, [`Super restore(${dose})`, 'Unicorn horn dust'], SANFEW_LEVEL)), // prettier-ignore
    ...[3, 4].map((dose) => recipe(`Mixture - step 2(${dose})`, [`Mixture - step 1(${dose})`, 'Snake weed'], SANFEW_LEVEL)), // prettier-ignore
    ...[3, 4].map((dose) => recipe(`Sanfew serum(${dose})`, [`Mixture - step 2(${dose})`, 'Nail beast nails'], SANFEW_LEVEL)), // prettier-ignore
    ...[3, 4].map((dose) => recipe(`Sanfew serum(${dose})`, [`Super restore(${dose})`, 'Unicorn horn dust', 'Snake weed', 'Nail beast nails'], SANFEW_LEVEL)), // prettier-ignore
];

describe('sortPageRecipes', () => {
    it('finds the recipe that makes a Sanfew serum among those for its mixtures and other doses', () => {
        const sorted = sort(
            { names: ['Sanfew serum(4)', 'Sanfew serum (4 dose)'], wikiVersion: '4 dose' },
            SANFEW_PAGE,
        );
        expect(sorted.fromScratch).toEqual(['Sanfew serum(4) < Super restore(4)']);
        expect(sorted.fromHalfMade).toEqual(['Sanfew serum(4) < Mixture - step 2(4)']);
        expect(sorted.others).toHaveLength(SANFEW_PAGE.length - 2);
    });

    it('leaves out a version the item is made from, or is made into', () => {
        const page = [
            recipe('Bottled dragonbreath (unpowered)', ['Vial', 'Dragonfruit']),
            recipe('Bottled dragonbreath', ['Bottled dragonbreath (unpowered)']),
        ];
        expect(sort({ names: ['Bottled dragonbreath'], wikiVersion: 'Powered' }, page)).toEqual({
            fromScratch: [],
            fromHalfMade: ['Bottled dragonbreath < Bottled dragonbreath (unpowered)'],
            others: ['Bottled dragonbreath (unpowered) < Vial'],
        });
        expect(sort({ names: ['Bottled dragonbreath (unpowered)'] }, page)).toEqual({
            fromScratch: ['Bottled dragonbreath (unpowered) < Vial'],
            fromHalfMade: [],
            others: ['Bottled dragonbreath < Bottled dragonbreath (unpowered)'],
        });
    });

    it('keeps a recipe for another dose when this dose has no recipe like it', () => {
        const page = [
            recipe('Strength potion(3)', ['Tarromin potion (unf)', 'Limpwurt root'], 12),
            recipe('Strength potion(4)', ['Coins', 'Limpwurt root']),
        ];
        const { fromScratch } = sort({ names: ['Strength potion(4)'], wikiVersion: '4 dose' }, page);
        expect(fromScratch).toEqual(['Strength potion(3) < Tarromin potion (unf)', 'Strength potion(4) < Coins']);
    });

    it("leaves out a version with other charges, which can't be poured from one to another", () => {
        const page = [recipe('Enchanted lyre (2)', ['Raw shark']), recipe('Enchanted lyre (3)', ['Raw manta ray'])];
        const sorted = sort({ names: ['Enchanted lyre(3)', 'Enchanted lyre (3)'], wikiVersion: '(3)' }, page);
        expect(sorted.fromScratch).toEqual(['Enchanted lyre (3) < Raw manta ray']);
        expect(sorted.others).toEqual(['Enchanted lyre (2) < Raw shark']);
    });

    it('keeps every recipe when none names the item', () => {
        const page = [recipe('Prayer potion(3)', ['Ranarr potion (unf)'], 38), recipe('Ring of dueling(8)', ['Ring'])];
        expect(sort({ names: ['Ring of dueling(7)'] }, page).fromScratch).toHaveLength(page.length);
        expect(sort({ names: ['Renamed item'] }, page).others).toEqual([]);
    });
});
