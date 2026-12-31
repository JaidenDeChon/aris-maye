import { describe, expect, it } from 'bun:test';
import {
    isMissingIngredient,
    isWrongDose,
    itemsMade,
    saleValue,
    toBankRecipes,
    type PlannerDoc,
    type PlannerSpec,
} from './bank-recipes';

type Uses = Record<string, number>;

function spec(uses: Uses, xp: Record<string, number> = {}, tools: string[] = [], level = 1): PlannerSpec {
    return {
        requiredSkills: Object.keys(xp).map((skillName) => ({ skillName, skillLevel: level })),
        experienceGranted: Object.entries(xp).map(([skillName, experienceAmount]) => ({ skillName, experienceAmount })),
        ingredients: [
            ...Object.entries(uses).map(([item, amount]) => ({ item, amount, consumedDuringCreation: true })),
            ...tools.map((item) => ({ item, amount: 1, consumedDuringCreation: false })),
        ],
    };
}

let nextId = 1;
function doc(name: string, fields: Partial<PlannerDoc> = {}): PlannerDoc {
    return { _id: name, id: nextId++, name, tradeable_on_ge: true, ...fields };
}

const stack = (name: string) => ({ name, stackable: true });

describe('itemsMade', () => {
    it.each([
        ['Arrow shaft', spec({ Logs: 1 }, { Fletching: 5 }, ['Knife']), 15],
        ['Arrow shaft', spec({ 'Oak logs': 1 }, { Fletching: 10 }, ['Knife']), 30],
        ['Arrow shaft', spec({ 'Magic logs': 1 }, { Fletching: 30 }, ['Knife']), 90],
        ['Headless arrow', spec({ 'Arrow shaft': 15, Feather: 15 }, { Fletching: 15 }), 15],
        ['Bronze brutal', spec({ 'Flighted ogre arrow': 6, 'Bronze nails': 6 }, { Fletching: 8.4 }), 6],
        ['Steel cannonball', spec({ 'Steel bar': 1 }, { Smithing: 25.6 }, ['Ammo mould']), 4],
        ['Steel cannonball', spec({ 'Steel bar': 2 }, { Smithing: 51.2 }, ['Double ammo mould']), 8],
        ['Bronze arrowtips', spec({ 'Bronze bar': 1 }, { Smithing: 12.5 }), 15],
        ['Adamant bolts(unf)', spec({ 'Adamantite bar': 1 }, { Smithing: 62.5 }), 10],
        ['Rune knife', spec({ 'Runite bar': 1 }, { Smithing: 75 }), 5],
        ['Ruby bolt tips', spec({ Ruby: 1 }, { Fletching: 6.3 }), 12],
        ['Amethyst dart tip', spec({ Amethyst: 1 }, { Crafting: 60 }), 8],
        ['Guam tar', spec({ 'Swamp tar': 15, 'Guam leaf': 1 }, { Herblore: 30 }), 15],
    ])('%s: a batch', (name, recipe, amount) => {
        expect(itemsMade(stack(name), recipe)).toBe(amount);
    });

    it('counts anything else as one', () => {
        const potion = spec({ 'Ranarr potion (unf)': 1, 'Snape grass': 1 }, { Herblore: 87.5 });
        expect(itemsMade({ name: 'Prayer potion(3)' }, potion)).toBe(1);
        expect(itemsMade({ name: 'Rune platebody' }, spec({ 'Runite bar': 5 }, { Smithing: 375 }))).toBe(1);
        expect(itemsMade({ name: 'Knife' }, spec({ 'Iron bar': 1 }))).toBe(1);
        // Equal piles only mean a batch for something that stacks.
        expect(itemsMade({ name: 'Odd armour' }, spec({ Hide: 3, Thread: 3 }))).toBe(1);
    });
});

describe('isWrongDose', () => {
    const byName = (ref: string) => ref;
    const mix = (...uses: string[]) => spec(Object.fromEntries(uses.map((name) => [name, 1])), { Herblore: 87.5 });

    it.each([
        ['Prayer potion(3)', mix('Ranarr potion (unf)', 'Snape grass')],
        ['Antidote++(4)', mix('Antidote++ (unf)', 'Magic roots')],
        ['Super combat potion(4)', mix('Super attack(4)', 'Super strength(4)', 'Super defence(4)', 'Torstol')],
        ['Attack mix(2)', mix('Attack potion(2)', 'Roe')],
        ['Ranarr potion (unf)', mix('Ranarr weed', 'Vial of water')],
        ['Ring of dueling(8)', spec({ 'Emerald ring': 1 }, { Magic: 37 })],
    ])('keeps %s', (name, recipe) => {
        expect(isWrongDose({ name }, recipe, byName)).toBe(false);
    });

    it.each([
        ['Prayer potion(4)', mix('Ranarr potion (unf)', 'Snape grass')],
        ['Prayer potion(1)', mix('Ranarr potion (unf)', 'Snape grass')],
        ['Antidote++(3)', mix('Antidote++ (unf)', 'Magic roots')],
        ['Super combat potion(3)', mix('Super attack(4)', 'Super strength(4)', 'Super defence(4)', 'Torstol')],
    ])('drops %s', (name, recipe) => {
        expect(isWrongDose({ name }, recipe, byName)).toBe(true);
    });
});

describe('isMissingIngredient', () => {
    it('spots a recipe whose missing part differs between its fuller versions', () => {
        const xp = { Fletching: 15 };
        const white = spec({ 'Arrow shaft': 15, Feather: 15 }, xp);
        const red = spec({ 'Arrow shaft': 15, 'Red feather': 15 }, xp);
        const none = spec({ 'Arrow shaft': 15 }, xp);
        expect(isMissingIngredient(none, [white, red, none])).toBe(true);
        expect(isMissingIngredient(white, [white, red, none])).toBe(false);
    });

    it('keeps a recipe with one fuller alternative, or a different result', () => {
        const sawmill = spec({ 'Oak logs': 1, Coins: 250 });
        expect(isMissingIngredient(sawmill, [sawmill, spec({ 'Oak logs': 1, Coins: 250, Sack: 1 })])).toBe(false);

        const furnace = spec({ 'Silver ore': 1 }, { Smithing: 13.7 });
        const superheat = (rune: string) => spec({ 'Silver ore': 1, [rune]: 4 }, { Smithing: 13.7, Magic: 53 });
        expect(isMissingIngredient(furnace, [furnace, superheat('Fire rune'), superheat('Lava rune')])).toBe(false);
    });
});

describe('saleValue', () => {
    const ironman = { ironman: true, natureRunePrice: 180 } as const;

    it('is the GE price after tax for a main', () => {
        expect(saleValue(doc('Yew longbow', { highPrice: 1_000, lowPrice: 900 }), { ironman: false })).toBe(980);
        expect(saleValue(doc('Yew longbow', { lowPrice: 1_000 }), { ironman: false })).toBe(980);
        expect(saleValue(doc('Quest cog', { cost: 1, tradeable_on_ge: false }), { ironman: false })).toBeNull();
    });

    it('is the better of an alch and the best shop for an Ironman, never the GE price', () => {
        const shop = (name: string, firstPrice: number, currency: string | null = null) => ({
            shop: name,
            firstPrice,
            currency,
        });
        const bow = { highPrice: 99_999, highalch: 768 };
        expect(saleValue(doc('Yew longbow', bow), ironman)).toBe(768 - 180);
        const storePrices = [
            shop("Sian's Ranged Weaponry", 704),
            shop('Unused shops', 5_000),
            shop('TzHaar', 9_000, 'Tokkul'),
        ];
        expect(saleValue(doc('Yew longbow', { ...bow, storePrices }), ironman)).toBe(704);
        expect(saleValue(doc('Arrow shaft', { highalch: 0, highPrice: 2 }), ironman)).toBeNull();
    });

    it('is face value for coins either way', () => {
        const coins = doc('Coins', { cost: 1, tradeable_on_ge: false });
        expect(saleValue(coins, { ironman: false })).toBe(1);
        expect(saleValue(coins, ironman)).toBe(1);
    });
});

describe('toBankRecipes', () => {
    it('turns documents into recipes, with coins as a fee and tools left out', () => {
        const logs = doc('Oak logs', { highPrice: 100 });
        const coins = doc('Coins', { cost: 1 });
        const saw = doc('Saw');
        const plank = doc('Oak plank', {
            highPrice: 500,
            creationSpecs: [spec({ 'Oak logs': 1, Coins: 250 }, { Runecraft: 2 }, ['Saw'], 15)],
        });
        const { items, recipes } = toBankRecipes([logs, coins, saw, plank], { ironman: false });
        expect(recipes).toEqual([
            {
                key: `${plank.id}:0`,
                makes: plank.id,
                amount: 1,
                ingredients: [{ id: logs.id, amount: 1 }],
                fee: 250,
                levels: [{ skill: 'runecrafting', level: 15 }],
                xp: [{ skill: 'runecrafting', amount: 2 }],
            },
        ]);
        expect(items).toContainEqual({ id: plank.id, name: 'Oak plank', value: 490 });
    });

    it('drops recipes it has no item for, that use nothing up, or that use the item itself', () => {
        const logs = doc('Logs');
        const odd = doc('Odd item', {
            creationSpecs: [
                spec({ Logs: 1, 'Unknown part': 1 }),
                spec({}, { Crafting: 5 }, ['Logs']),
                spec({ Logs: 1, 'Odd item': 1 }),
                { ...spec({ Logs: 1 }), missingIngredients: [{ name: 'Blood sac', amount: 50 }] },
            ],
        });
        expect(toBankRecipes([logs, odd], { ironman: false }).recipes).toEqual([]);
    });
});
