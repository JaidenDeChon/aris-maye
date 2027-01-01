import { formatWithCommas } from '#lib/helpers/format-number.ts';
import { isCurrencyItem } from '#lib/helpers/ingredient-price.ts';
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
    /** The most gp to give up for each XP. Steps that cost more are left out. Any amount by default. */
    costLimit?: number;
};

const LOWEST_LEVEL = 1;

/** Lets 33.999999 goes count as 34, because the solver's answers carry small rounding errors. */
const ROUNDING_ALLOWANCE = 1e-6;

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

/** What one go of a recipe is worth to the player. */
type Score = {
    /** The XP that counts towards the plan. */
    xp: number;
    gp: number;
    /** What the plan makes the most of, most important first. */
    goals: [number, number];
    /** Whether it's worth doing for its own sake, and not only for a later step. */
    worthwhile: boolean;
};

/**
 * Scores one go. With no cost limit, XP comes first and gp settles ties. With one, each XP is worth
 * that much gp, so a step has to give enough XP to cover what it costs.
 */
function scoreOf(xp: number, gp: number, costLimit: number): Score {
    const goals: Score['goals'] = costLimit === Infinity ? [xp, gp] : [xp * costLimit + gp, xp];
    return { xp, gp, goals, worthwhile: xp > 0 && goals[0] >= 0 };
}

const usedOf = ({ ingredients }: PlannerRecipe, id: number) =>
    ingredients.find((ingredient) => ingredient.id === id)?.amount ?? 0;
const madeOf = ({ makes, amount }: PlannerRecipe, id: number) => (makes === id ? amount : 0);

/** How many times to make each recipe to reach the goals, before rounding to whole goes. */
function bestAmounts(
    recipes: PlannerRecipe[],
    supplies: PlanRequest['supplies'],
    scores: ReadonlyMap<PlannerRecipe, Score>,
): number[] {
    const givesNoXp = (recipe: PlannerRecipe) => scores.get(recipe)!.xp === 0;
    const ingredientIds = [...new Set(recipes.flatMap(({ ingredients }) => ingredients.map(({ id }) => id)))];
    const madeForNoXp = [...new Set(recipes.filter(givesNoXp).map(({ makes }) => makes))];
    return solveLinearProgram({
        objectives: [0, 1].map((goal) => recipes.map((recipe) => scores.get(recipe)!.goals[goal])),
        usage: [
            // No item can be used more than the bank and the plan provide.
            ...ingredientIds.map((id) => recipes.map((recipe) => usedOf(recipe, id) - madeOf(recipe, id))),
            // What a step makes for no XP can't be more than later steps use, however well it sells.
            ...madeForNoXp.map((id) =>
                recipes.map((recipe) => (givesNoXp(recipe) ? madeOf(recipe, id) : 0) - usedOf(recipe, id)),
            ),
        ],
        limits: [...ingredientIds.map((id) => supplies.get(id) ?? 0), ...madeForNoXp.map(() => 0)],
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

    /** Takes back goes whose results nothing used, beyond the number that were meant to be kept. */
    undoSpare(recipe: PlannerRecipe, keep: number): void {
        const goes = this.goes.get(recipe) ?? 0;
        const spare = (this.left.get(recipe.makes) ?? 0) - keep;
        const count = Math.min(goes, Math.floor(spare / recipe.amount));
        if (count <= 0) return;
        for (const { id, amount } of recipe.ingredients) this.left.set(id, (this.left.get(id) ?? 0) + amount * count);
        this.left.set(recipe.makes, (this.left.get(recipe.makes) ?? 0) - recipe.amount * count);
        if (count === goes) this.goes.delete(recipe);
        else this.goes.set(recipe, goes - count);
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
 * plans give the same XP, it takes the one that's better for the player's gp. A cost limit leaves out
 * XP that would cost more than that.
 */
export function planBank({ supplies, data, levels, skill = null, costLimit = Infinity }: PlanRequest): BankPlan {
    const items = itemsById(data.items);
    const valueOf = (id: number) => items.get(id)?.value ?? 0;
    const gpOf = (recipe: PlannerRecipe) =>
        recipe.amount * valueOf(recipe.makes) -
        recipe.ingredients.reduce((sum, { id, amount }) => sum + amount * valueOf(id), 0) -
        recipe.fee;

    const makeable = data.recipes.filter((recipe) => canMake(recipe, levels));
    const scores = new Map(
        makeable.map((recipe) => [recipe, scoreOf(xpThatCounts(recipe, skill), gpOf(recipe), costLimit)]),
    );
    const score = (recipe: PlannerRecipe) => scores.get(recipe)!;
    const bestFirst = withoutLoops(
        makeable.sort((a, b) => {
            const [first, second] = score(a).goals;
            const [otherFirst, otherSecond] = score(b).goals;
            return otherFirst - first || otherSecond - second;
        }),
    );
    const recipes = inMakingOrder(bestFirst);

    const bank = new WorkingBank(supplies);
    const amounts = bestAmounts(recipes, supplies, scores);
    recipes.forEach((recipe, index) => bank.make(recipe, Math.floor(amounts[index] + ROUNDING_ALLOWANCE)));

    // Rounding down can leave a step feeding nothing, and a few supplies over. Take back the first,
    // last steps first, then spend what's left on anything still worth doing.
    const plannedToKeep = (id: number) =>
        recipes.reduce(
            (left, recipe, index) => left + amounts[index] * (madeOf(recipe, id) - usedOf(recipe, id)),
            supplies.get(id) ?? 0,
        );
    for (const recipe of [...recipes].reverse()) {
        if (score(recipe).worthwhile) continue;
        bank.undoSpare(recipe, score(recipe).xp > 0 ? Math.ceil(plannedToKeep(recipe.makes) - ROUNDING_ALLOWANCE) : 0);
    }
    const worthwhile = bestFirst.filter((recipe) => score(recipe).worthwhile);
    let madeMore = true;
    while (madeMore) madeMore = worthwhile.some((recipe) => bank.make(recipe, Infinity) > 0);

    const xpFrom = (recipe: PlannerRecipe) => score(recipe).xp * bank.goes.get(recipe)!;
    const steps = inMakingOrder([...bank.goes.keys()].sort((a, b) => xpFrom(b) - xpFrom(a))).map((recipe) =>
        toStep(recipe, bank.goes.get(recipe)!, gpOf(recipe)),
    );

    const xp = totalBySkill(steps);
    const used = new Set(steps.flatMap((step) => step.uses.map(({ id }) => id)));
    const changed = [...bank.left].filter(([id, left]) => left !== (supplies.get(id) ?? 0)).map(([id]) => id);
    return {
        steps,
        xp,
        totalXp: xp.reduce((sum, { amount }) => sum + amount, 0),
        gp: steps.reduce((sum, step) => sum + step.gp, 0),
        suppliesUsed: [...supplies.keys()].filter((id) => used.has(id)).length,
        // Coins go towards fees, which count as gp rather than as a supply.
        unused: Array.from(supplies, ([id, amount]): PlannerIngredient => ({ id, amount })).filter(
            ({ id }) => !used.has(id) && !isCurrencyItem(items.get(id)?.name),
        ),
        unpriced: changed.filter((id) => (items.get(id)?.value ?? null) === null),
    };
}

/** A cost limit in words: "Max 100 gp/XP". */
export function costLimitLabel(costLimit: number): string {
    return costLimit === Infinity ? 'Any cost' : `Max ${formatWithCommas(costLimit)} gp/XP`;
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
