import { describe, expect, it } from 'bun:test';
import type { BankPlan, PlannerRecipe } from '#lib/models/bank-planner.ts';
import {
    costLimitLabel,
    inMakingOrder,
    isBankRecipes,
    planBank,
    sortSteps,
    trainableSkills,
    withoutLoops,
    type PlanRequest,
} from './bank-planner';

/** Item ids are made up; only which recipe uses what matters. */
const ITEM = {
    log: 1,
    string: 2,
    unstrung: 3,
    bow: 4,
    bar: 5,
    dagger: 6,
    platebody: 7,
    herb: 8,
    vial: 9,
    unfinished: 10,
    secondary: 11,
    potion: 12,
    hide: 13,
    leather: 14,
    Coins: 15,
} as const;
type ItemName = keyof typeof ITEM;

type RecipeSketch = {
    makes: ItemName;
    from: Partial<Record<ItemName, number>>;
    xp?: Record<string, number>;
    amount?: number;
    level?: number;
    fee?: number;
};

const recipe = ({ makes, from, xp = {}, amount = 1, level = 1, fee = 0 }: RecipeSketch): PlannerRecipe => {
    const [skill = 'crafting'] = Object.keys(xp);
    return {
        key: `${makes}:${Object.keys(from).join('+')}`,
        makes: ITEM[makes],
        amount,
        ingredients: Object.entries(from).map(([name, needed]) => ({ id: ITEM[name as ItemName], amount: needed })),
        fee,
        levels: [{ skill, level }],
        xp: Object.entries(xp).map(([name, given]) => ({ skill: name, amount: given })),
    };
};

const fletchBow = recipe({ makes: 'unstrung', from: { log: 1 }, xp: { fletching: 75 } });
const stringBow = recipe({ makes: 'bow', from: { unstrung: 1, string: 1 }, xp: { fletching: 75 } });
const mixHerb = recipe({ makes: 'unfinished', from: { herb: 1, vial: 1 } });
const brew = recipe({ makes: 'potion', from: { unfinished: 1, secondary: 1 }, xp: { herblore: 87.5 } });
const smithDagger = recipe({ makes: 'dagger', from: { bar: 1 }, xp: { smithing: 37.5 } });
const smithBody = recipe({ makes: 'platebody', from: { bar: 5 }, xp: { smithing: 187.5 } });

type PlanSketch = {
    bank: Partial<Record<ItemName, number>>;
    recipes: PlannerRecipe[];
    values?: Partial<Record<ItemName, number | null>>;
    levels?: PlanRequest['levels'];
    skill?: string;
    costLimit?: number;
};

function plan({ bank, recipes, values = {}, levels = {}, skill, costLimit }: PlanSketch): BankPlan {
    return planBank({
        supplies: new Map(Object.entries(bank).map(([name, amount]) => [ITEM[name as ItemName], amount])),
        data: {
            items: Object.entries(ITEM).map(([name, id]) => ({ id, name, value: values[name as ItemName] ?? null })),
            recipes,
        },
        levels,
        skill,
        costLimit,
    });
}

/** How many of each item the plan makes, by name. */
function made(result: BankPlan): Record<string, number> {
    const names = new Map<number, string>(Object.entries(ITEM).map(([name, id]) => [id, name]));
    return Object.fromEntries(result.steps.map((step) => [names.get(step.recipe.makes)!, step.made]));
}

/** What's left of every item after the plan, to check nothing was spent twice. */
function leftovers(bank: PlanSketch['bank'], result: BankPlan): number[] {
    const left = new Map(Object.entries(bank).map(([name, amount]) => [ITEM[name as ItemName] as number, amount]));
    for (const step of result.steps) {
        for (const { id, amount } of step.uses) left.set(id, (left.get(id) ?? 0) - amount);
        left.set(step.recipe.makes, (left.get(step.recipe.makes) ?? 0) + step.made);
    }
    return [...left.values()];
}

describe('planBank', () => {
    it('makes as many as the scarcest supply allows', () => {
        const result = plan({ bank: { unstrung: 30, string: 12 }, recipes: [stringBow] });
        expect(made(result)).toEqual({ bow: 12 });
        expect(result.totalXp).toBe(900);
    });

    it('spends a supply that two recipes want only once', () => {
        const bank = { bar: 12 };
        const result = plan({ bank, recipes: [smithDagger, smithBody] });
        expect(result.totalXp).toBeCloseTo(12 * 37.5);
        expect(leftovers(bank, result).every((left) => left >= 0)).toBe(true);
    });

    it('splits a shared supply to get more than using it all one way', () => {
        // A string turns a log into 160 XP and there are only 4. Daggers earn less per log but
        // need nothing else, so the best plan does both.
        const richBow = recipe({ makes: 'bow', from: { log: 1, string: 1 }, xp: { fletching: 160 } });
        const shield = recipe({ makes: 'dagger', from: { log: 1 }, xp: { fletching: 50 } });
        const result = plan({ bank: { log: 10, string: 4 }, recipes: [shield, richBow] });
        expect(made(result)).toEqual({ bow: 4, dagger: 6 });
        expect(result.totalXp).toBe(4 * 160 + 6 * 50);
    });

    it('feeds what one step makes into the next, in that order', () => {
        const result = plan({ bank: { log: 20, string: 15, unstrung: 5 }, recipes: [stringBow, fletchBow] });
        expect(made(result)).toEqual({ unstrung: 20, bow: 15 });
        expect(result.steps.map((step) => step.recipe)).toEqual([fletchBow, stringBow]);
        expect(result.totalXp).toBe(20 * 75 + 15 * 75);
    });

    it('takes a step that gives no XP only as far as a later one needs it', () => {
        const values = { herb: 1, vial: 1, unfinished: 5_000 };
        const result = plan({
            bank: { herb: 40, vial: 100, secondary: 25 },
            recipes: [mixHerb, brew],
            values,
        });
        expect(made(result)).toEqual({ unfinished: 25, potion: 25 });
        expect(plan({ bank: { herb: 40, vial: 100 }, recipes: [mixHerb], values }).steps).toEqual([]);
    });

    it('counts every item a batch recipe makes', () => {
        const shafts = recipe({ makes: 'unstrung', from: { log: 1 }, xp: { fletching: 5 }, amount: 15 });
        const arrows = recipe({ makes: 'bow', from: { unstrung: 15, string: 15 }, xp: { fletching: 15 }, amount: 15 });
        const result = plan({ bank: { log: 10, string: 100 }, recipes: [shafts, arrows] });
        expect(made(result)).toEqual({ unstrung: 150, bow: 90 });
    });

    it('only uses recipes the player has the levels for', () => {
        const hard = recipe({ makes: 'platebody', from: { bar: 1 }, xp: { smithing: 500 }, level: 90 });
        const recipes = [hard, smithDagger];
        expect(made(plan({ bank: { bar: 3 }, recipes, levels: { smithing: 89 } }))).toEqual({ dagger: 3 });
        expect(made(plan({ bank: { bar: 3 }, recipes, levels: { smithing: 90 } }))).toEqual({ platebody: 3 });
        expect(made(plan({ bank: { bar: 3 }, recipes: [hard] }))).toEqual({});
    });

    it('puts everything towards one skill when asked', () => {
        const craftLog = recipe({ makes: 'dagger', from: { log: 1 }, xp: { crafting: 10 } });
        const recipes = [fletchBow, craftLog];
        expect(plan({ bank: { log: 8 }, recipes }).xp).toEqual([{ skill: 'fletching', amount: 600 }]);
        expect(plan({ bank: { log: 8 }, recipes, skill: 'crafting' }).xp).toEqual([{ skill: 'crafting', amount: 80 }]);
    });

    it('takes the option that is better for gp when the XP is the same', () => {
        const values = { bar: 100, dagger: 50, platebody: 900 };
        const result = plan({ bank: { bar: 10 }, recipes: [smithDagger, smithBody], values });
        expect(made(result)).toEqual({ platebody: 2 });
        expect(result.gp).toBe(2 * 900 - 10 * 100);
    });

    it('spends what rounding to whole items leaves over', () => {
        const values = { bar: 100, dagger: 50, platebody: 900 };
        const result = plan({ bank: { bar: 13 }, recipes: [smithDagger, smithBody], values });
        expect(made(result)).toEqual({ platebody: 2, dagger: 3 });
    });

    it('works out gp from the bank before and after, so a middle step cancels out', () => {
        const values = { log: 200, string: 50, unstrung: 9_999, bow: 500 };
        const result = plan({ bank: { log: 10, string: 10 }, recipes: [fletchBow, stringBow], values });
        expect(result.gp).toBe(10 * 500 - 10 * 200 - 10 * 50);
    });

    it('takes coin fees off the gp without needing coins in the bank', () => {
        const tan = recipe({ makes: 'leather', from: { hide: 1 }, fee: 20 });
        const sew = recipe({ makes: 'bow', from: { leather: 1 }, xp: { crafting: 62 } });
        const result = plan({ bank: { hide: 5 }, recipes: [tan, sew], values: { hide: 100, bow: 150 } });
        expect(result.gp).toBe(5 * 150 - 5 * 100 - 5 * 20);
    });

    describe('with a cost limit', () => {
        // Each dagger loses 1,000 gp for 37.5 XP, a little under 27 gp per XP.
        const daggers = { bank: { bar: 4 }, recipes: [smithDagger], values: { bar: 1_000 } };

        it('leaves out XP that costs more than the limit', () => {
            expect(made(plan({ ...daggers, costLimit: 26 }))).toEqual({});
            expect(made(plan({ ...daggers, costLimit: 27 }))).toEqual({ dagger: 4 });
            expect(made(plan(daggers))).toEqual({ dagger: 4 });
        });

        it('takes less XP when the extra would cost too much', () => {
            // A platebody gives 5 more XP than 5 daggers would, and costs 2,500 gp more.
            const body = recipe({ makes: 'platebody', from: { bar: 5 }, xp: { smithing: 192.5 } });
            const sketch = { bank: { bar: 5 }, recipes: [smithDagger, body], values: { bar: 1_000, dagger: 500 } };
            expect(made(plan({ ...sketch, costLimit: 100 }))).toEqual({ dagger: 5 });
            expect(made(plan({ ...sketch, costLimit: 600 }))).toEqual({ platebody: 1 });
        });

        it('judges a chain by what the whole of it costs', () => {
            // The middle step alone loses 5,000 gp for 75 XP, but the bow earns it back.
            const chain = {
                bank: { log: 10, string: 10 },
                recipes: [fletchBow, stringBow],
                values: { log: 5_000, string: 1, bow: 5_500 },
            };
            expect(made(plan({ ...chain, costLimit: 10 }))).toEqual({ unstrung: 10, bow: 10 });
            expect(made(plan({ ...chain, bank: { log: 10, string: 3 }, costLimit: 10 }))).toEqual({
                unstrung: 3,
                bow: 3,
            });
        });

        it('keeps a costly last step that a profitable step before it pays for', () => {
            const values = { herb: 1, vial: 1, unfinished: 9_000, secondary: 1 };
            const result = plan({
                bank: { herb: 7, vial: 7, secondary: 5 },
                recipes: [mixHerb, brew],
                values,
                costLimit: 10,
            });
            expect(made(result)).toEqual({ unfinished: 5, potion: 5 });
        });

        it("takes back a costly step when there isn't enough for the one it feeds", () => {
            const paste = recipe({ makes: 'unfinished', from: { herb: 1 }, xp: { herblore: 6 } });
            const liquor = recipe({ makes: 'potion', from: { unfinished: 30 }, xp: { herblore: 190 } });
            const sketch = { recipes: [paste, liquor], values: { herb: 100, potion: 3_000 }, costLimit: 10 };
            expect(made(plan({ ...sketch, bank: { herb: 29 } }))).toEqual({});
            expect(made(plan({ ...sketch, bank: { herb: 70 } }))).toEqual({ unfinished: 60, potion: 2 });
        });
    });

    it('says which supplies it used, left alone, and could not price', () => {
        const result = plan({
            bank: { log: 5, herb: 3 },
            recipes: [fletchBow],
            values: { log: 10, unstrung: null },
        });
        expect(result.suppliesUsed).toBe(1);
        expect(result.unused).toEqual([{ id: ITEM.herb, amount: 3 }]);
        expect(result.unpriced).toEqual([ITEM.unstrung]);
    });

    it("doesn't call coins unused, since they pay the fees", () => {
        const result = plan({ bank: { log: 5, herb: 3, Coins: 1_000 }, recipes: [fletchBow] });
        expect(result.unused).toEqual([{ id: ITEM.herb, amount: 3 }]);
    });

    it('is empty for an empty bank or no recipes', () => {
        const nothing = { steps: [], xp: [], totalXp: 0, gp: 0, suppliesUsed: 0, unused: [], unpriced: [] };
        expect(plan({ bank: {}, recipes: [fletchBow] })).toEqual(nothing);
        expect(plan({ bank: {}, recipes: [] })).toEqual(nothing);
    });

    it('does not turn two recipes that undo each other into endless XP', () => {
        const unstring = recipe({ makes: 'unstrung', from: { bow: 1 }, xp: { crafting: 4 } });
        const result = plan({ bank: { unstrung: 10, string: 1_000 }, recipes: [stringBow, unstring] });
        expect(made(result)).toEqual({ bow: 10 });
    });

    it('plans a large, tangled bank without overspending', () => {
        // A repeatable stand-in for chance: 150 supplies, each made into things that feed each other.
        const SUPPLY_COUNT = 150;
        const RECIPE_COUNT = 600;
        let seed = 7;
        const pick = (below: number) => {
            seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
            return seed % below;
        };
        const supplies = new Map(Array.from({ length: SUPPLY_COUNT }, (_, id) => [id, 1 + pick(10_000)]));
        const recipes = Array.from({ length: RECIPE_COUNT }, (_, index): PlannerRecipe => {
            const makes = SUPPLY_COUNT + index;
            const ids = [...new Set([pick(SUPPLY_COUNT), pick(makes), pick(makes)])];
            return {
                key: String(index),
                makes,
                amount: 1 + pick(3),
                ingredients: ids.map((id) => ({ id, amount: 1 + pick(5) })),
                fee: 0,
                levels: [],
                xp: pick(4) ? [{ skill: 'crafting', amount: 1 + pick(200) }] : [],
            };
        });
        const items = Array.from({ length: SUPPLY_COUNT + RECIPE_COUNT }, (_, id) => ({
            id,
            name: String(id),
            value: pick(5_000),
        }));

        const result = planBank({ supplies, data: { items, recipes }, levels: {} });

        const left = new Map(supplies);
        for (const step of result.steps) {
            for (const { id, amount } of step.uses) {
                left.set(id, (left.get(id) ?? 0) - amount);
                // In order, so a step can't use something a later one makes.
                expect(left.get(id)).toBeGreaterThanOrEqual(0);
            }
            left.set(step.recipe.makes, (left.get(step.recipe.makes) ?? 0) + step.made);
        }
        expect(result.totalXp).toBeGreaterThan(0);
    });
});

describe('plan helpers', () => {
    it('keeps the first of two recipes that would go round in a circle', () => {
        const forward = recipe({ makes: 'bow', from: { log: 1 } });
        const back = recipe({ makes: 'log', from: { bow: 1 } });
        expect(withoutLoops([forward, back])).toEqual([forward]);
        expect(withoutLoops([back, forward])).toEqual([back]);
    });

    it('puts makers before users however they arrive', () => {
        expect(inMakingOrder([stringBow, fletchBow, smithDagger])).toEqual([fletchBow, stringBow, smithDagger]);
    });

    it('puts a cost limit in words', () => {
        expect(costLimitLabel(1_000)).toBe('Max 1,000 gp/XP');
        expect(costLimitLabel(Infinity)).toBe('Any cost');
    });

    it('lists the skills the player can train', () => {
        const hard = recipe({ makes: 'potion', from: { herb: 1 }, xp: { herblore: 1 }, level: 99 });
        expect(trainableSkills({ items: [], recipes: [smithDagger, fletchBow, hard] }, {})).toEqual([
            'fletching',
            'smithing',
        ]);
    });

    it('sorts steps without changing the plan', () => {
        const { steps } = plan({
            bank: { log: 1, bar: 10 },
            recipes: [fletchBow, smithDagger],
            values: { unstrung: 900, dagger: 1 },
        });
        expect(sortSteps(steps, 'xp').map((step) => step.recipe)).toEqual([smithDagger, fletchBow]);
        expect(sortSteps(steps, 'gp').map((step) => step.recipe)).toEqual([fletchBow, smithDagger]);
        expect(sortSteps(steps, 'order')).toBe(steps);
    });
});

describe('isBankRecipes', () => {
    const items = [
        { id: ITEM.log, name: 'Logs', value: 100 },
        { id: ITEM.bow, name: 'Bow', value: null },
    ];
    const recipes = [recipe({ makes: 'bow', from: { log: 1 }, xp: { fletching: 5 } })];

    it('accepts what the server sends', () => {
        expect(isBankRecipes({ items, recipes })).toBe(true);
        expect(isBankRecipes({ items: [], recipes: [] })).toBe(true);
    });

    it.each([
        ['nothing', null],
        ['an error message', { message: 'Internal error' }],
        ['a list', items],
        ['no recipes', { items }],
        ['an item with no name', { items: [{ id: ITEM.log, value: 1 }], recipes }],
        ['a recipe with no ingredients', { items, recipes: [{ ...recipes[0], ingredients: undefined }] }],
        ['an amount sent as text', { items, recipes: [{ ...recipes[0], amount: '1' }] }],
    ])('rejects %s', (_, answer) => {
        expect(isBankRecipes(answer)).toBe(false);
    });
});
