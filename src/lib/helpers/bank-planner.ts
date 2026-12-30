import { solveLinearProgram } from '#lib/helpers/linear-program.ts';
import type {
    BankPlan,
    BankRecipes,
    PlannerIngredient,
    PlannerItem,
    PlannerRecipe,
    PlanStep,
    SkillXp,
} from '#lib/models/bank-planner.ts';

export type PlanRequest = {
    /** Quantity by item id. */
    supplies: ReadonlyMap<number, number>;
    data: BankRecipes;
    /** The player's level in each skill. A missing skill counts as level 1. */
    levels: Readonly<Record<string, number>>;
    /** Count XP in this skill only, or in every skill when null. */
    skill?: string | null;
};

const LOWEST_LEVEL = 1;

/** Lets 33.999999 goes count as 34, because the solver's answers carry small rounding errors. */
const ROUNDING_ALLOWANCE = 1e-6;

/** The gp score of a recipe that gives no XP, so it's only made when a later step needs it. */
const NO_XP_PENALTY = -1;

export function canMake(recipe: PlannerRecipe, levels: PlanRequest['levels']): boolean {
    return recipe.levels.every(({ skill, level }) => (levels[skill] ?? LOWEST_LEVEL) >= level);
}

/** The XP from one go that counts towards the plan. */
function xpThatCounts(recipe: PlannerRecipe, skill: string | null): number {
    return recipe.xp.reduce((sum, xp) => (skill === null || xp.skill === skill ? sum + xp.amount : sum), 0);
}

/**
 * Leaves out recipes that would undo another, such as breaking down something just made. Followed
 * in a circle, a pair like that would give endless XP from one set of supplies. Earlier recipes win.
 */
export function withoutLoops(recipes: PlannerRecipe[]): PlannerRecipe[] {
    const madeFrom = new Map<number, Set<number>>();
    const leadsTo = (start: number, target: number): boolean => {
        const seen = new Set([start]);
        for (const id of seen) {
            if (id === target) return true;
            madeFrom.get(id)?.forEach((next) => seen.add(next));
        }
        return false;
    };

    return recipes.filter((recipe) => {
        if (recipe.ingredients.some(({ id }) => leadsTo(recipe.makes, id))) return false;
        for (const { id } of recipe.ingredients) {
            const products = madeFrom.get(id) ?? new Set();
            madeFrom.set(id, products.add(recipe.makes));
        }
        return true;
    });
}

/** Reorders recipes so anything that makes an ingredient comes before the recipe that uses it. */
export function inMakingOrder(recipes: PlannerRecipe[]): PlannerRecipe[] {
    const makers = new Map<number, PlannerRecipe[]>();
    for (const recipe of recipes) makers.set(recipe.makes, [...(makers.get(recipe.makes) ?? []), recipe]);
    const ordered = new Set<PlannerRecipe>();
    const add = (recipe: PlannerRecipe) => {
        if (ordered.has(recipe)) return;
        for (const { id } of recipe.ingredients) makers.get(id)?.forEach(add);
        ordered.add(recipe);
    };
    recipes.forEach(add);
    return [...ordered];
}

/** How many times to make each recipe for the most XP, before rounding to whole goes. */
function bestAmounts(
    recipes: PlannerRecipe[],
    supplies: PlanRequest['supplies'],
    xpOf: (recipe: PlannerRecipe) => number,
    gpOf: (recipe: PlannerRecipe) => number,
): number[] {
    const ingredientIds = [...new Set(recipes.flatMap(({ ingredients }) => ingredients.map(({ id }) => id)))];
    return solveLinearProgram({
        objectives: [
            recipes.map(xpOf),
            recipes.map((recipe) => (xpOf(recipe) > 0 ? gpOf(recipe) : Math.min(gpOf(recipe), NO_XP_PENALTY))),
        ],
        usage: ingredientIds.map((id) =>
            recipes.map((recipe) => {
                const used = recipe.ingredients.find((ingredient) => ingredient.id === id)?.amount ?? 0;
                return used - (recipe.makes === id ? recipe.amount : 0);
            }),
        ),
        limits: ingredientIds.map((id) => supplies.get(id) ?? 0),
    });
}

/** The bank while the plan is carried out, so whole goes never use more than is really there. */
class WorkingBank {
    readonly left: Map<number, number>;
    readonly goes = new Map<PlannerRecipe, number>();

    constructor(supplies: PlanRequest['supplies']) {
        this.left = new Map(supplies);
    }

    /** How many times a recipe can be made from what's left. */
    limit(recipe: PlannerRecipe): number {
        return Math.min(...recipe.ingredients.map(({ id, amount }) => Math.floor((this.left.get(id) ?? 0) / amount)));
    }

    make(recipe: PlannerRecipe, wanted: number): number {
        const count = Math.min(wanted, this.limit(recipe));
        if (count <= 0) return 0;
        for (const { id, amount } of recipe.ingredients) this.left.set(id, (this.left.get(id) ?? 0) - amount * count);
        this.left.set(recipe.makes, (this.left.get(recipe.makes) ?? 0) + recipe.amount * count);
        this.goes.set(recipe, (this.goes.get(recipe) ?? 0) + count);
        return count;
    }
}

function toStep(recipe: PlannerRecipe, goes: number, gpEach: number): PlanStep {
    const xp = recipe.xp.map(({ skill, amount }) => ({ skill, amount: amount * goes }));
    return {
        recipe,
        made: recipe.amount * goes,
        xp,
        totalXp: xp.reduce((sum, { amount }) => sum + amount, 0),
        gp: gpEach * goes,
        fee: recipe.fee * goes,
        uses: recipe.ingredients.map(({ id, amount }) => ({ id, amount: amount * goes })),
    };
}

function totalBySkill(steps: PlanStep[]): SkillXp[] {
    const totals = new Map<string, number>();
    for (const { skill, amount } of steps.flatMap((step) => step.xp)) {
        totals.set(skill, (totals.get(skill) ?? 0) + amount);
    }
    return Array.from(totals, ([skill, amount]) => ({ skill, amount })).sort((a, b) => b.amount - a.amount);
}

/**
 * Works out what to make from a bank to get the most XP.
 *
 * Recipes compete: yew logs can become longbows or shortbows, and an unstrung bow made in one step
 * is wanted by the next. Adding up what each recipe could do alone would spend the same logs twice,
 * so the whole bank is planned at once. For every item, what the plan uses can't be more than what
 * the player has plus what the plan makes, and within that the solver finds the most XP. Where two
 * plans give the same XP, it takes the one that's better for the player's gp.
 */
export function planBank({ supplies, data, levels, skill = null }: PlanRequest): BankPlan {
    const values = new Map(data.items.map((item) => [item.id, item.value]));
    const valueOf = (id: number) => values.get(id) ?? 0;
    const xpOf = (recipe: PlannerRecipe) => xpThatCounts(recipe, skill);
    const gpOf = (recipe: PlannerRecipe) =>
        recipe.amount * valueOf(recipe.makes) -
        recipe.ingredients.reduce((sum, { id, amount }) => sum + amount * valueOf(id), 0) -
        recipe.fee;

    const mostXpFirst = data.recipes
        .filter((recipe) => canMake(recipe, levels))
        .sort((a, b) => xpOf(b) - xpOf(a) || gpOf(b) - gpOf(a));
    const recipes = inMakingOrder(withoutLoops(mostXpFirst));

    const bank = new WorkingBank(supplies);
    const amounts = bestAmounts(recipes, supplies, xpOf, gpOf);
    recipes.forEach((recipe, index) => bank.make(recipe, Math.floor(amounts[index] + ROUNDING_ALLOWANCE)));

    // Rounding down can leave a few supplies over. Spend them on whatever still gives XP.
    const givesXp = mostXpFirst.filter((recipe) => recipes.includes(recipe) && xpOf(recipe) > 0);
    let madeMore = true;
    while (madeMore) madeMore = givesXp.some((recipe) => bank.make(recipe, Infinity) > 0);

    const steps = inMakingOrder(
        [...bank.goes.keys()].sort((a, b) => xpOf(b) * bank.goes.get(b)! - xpOf(a) * bank.goes.get(a)!),
    ).map((recipe) => toStep(recipe, bank.goes.get(recipe)!, gpOf(recipe)));

    const xp = totalBySkill(steps);
    const used = new Set(steps.flatMap((step) => step.uses.map(({ id }) => id)));
    const changed = [...bank.left].filter(([id, left]) => left !== (supplies.get(id) ?? 0)).map(([id]) => id);
    return {
        steps,
        xp,
        totalXp: xp.reduce((sum, { amount }) => sum + amount, 0),
        gp: steps.reduce((sum, step) => sum + step.gp, 0),
        suppliesUsed: [...supplies.keys()].filter((id) => used.has(id)).length,
        unused: Array.from(supplies, ([id, amount]): PlannerIngredient => ({ id, amount })).filter(
            ({ id }) => !used.has(id),
        ),
        unpriced: changed.filter((id) => (values.get(id) ?? null) === null),
    };
}

/** The skills a bank could train at the player's levels, in name order. */
export function trainableSkills(data: BankRecipes, levels: PlanRequest['levels']): string[] {
    const skills = data.recipes.filter((recipe) => canMake(recipe, levels)).flatMap(({ xp }) => xp);
    return [...new Set(skills.map(({ skill }) => skill))].sort();
}

export type StepSort = 'order' | 'xp' | 'gp';

/** The plan's steps in the order the player asked to see them. */
export function sortSteps(steps: PlanStep[], sort: StepSort): PlanStep[] {
    if (sort === 'order') return steps;
    const score = (step: PlanStep) => (sort === 'xp' ? step.totalXp : step.gp);
    return [...steps].sort((a, b) => score(b) - score(a));
}

type Fields<T> = Record<keyof T, unknown>;

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;
const isListOf = (value: unknown, check: (entry: unknown) => boolean) => Array.isArray(value) && value.every(check);

function isPlannerItem(value: unknown): value is PlannerItem {
    if (!isObject(value)) return false;
    const { id, name, value: worth } = value as Fields<PlannerItem>;
    return typeof id === 'number' && typeof name === 'string' && (worth === null || typeof worth === 'number');
}

function isPlannerRecipe(value: unknown): value is PlannerRecipe {
    if (!isObject(value)) return false;
    const { key, makes, amount, fee, ingredients, levels, xp } = value as Fields<PlannerRecipe>;
    return (
        typeof key === 'string' &&
        [makes, amount, fee].every((field) => typeof field === 'number') &&
        [ingredients, levels, xp].every((field) => isListOf(field, isObject))
    );
}

/** Whether an answer from the server is something `planBank` can work with. */
export function isBankRecipes(value: unknown): value is BankRecipes {
    if (!isObject(value)) return false;
    const { items, recipes } = value as Fields<BankRecipes>;
    return isListOf(items, isPlannerItem) && isListOf(recipes, isPlannerRecipe);
}

/** The planner's items by id, for putting names to a plan. */
export function itemsById(items: PlannerItem[]): Map<number, PlannerItem> {
    return new Map(items.map((item) => [item.id, item]));
}

const xpFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

/** An XP amount with separators, keeping the tenths some recipes give: 1,312.5. */
export function formatXp(amount: number): string {
    return xpFormat.format(amount);
}
