/**
 * Finds what stored recipes are missing, by comparing them with the wiki's.
 *
 * The importer used to leave out an ingredient whose name it didn't know, which is what a rename looks
 * like. What it stored is then the wiki's recipe with something left out, and that's how it is
 * recognised here.
 */
import { correctMisreadXp } from '#lib/helpers/misread-xp.ts';
import type { GameItemCreationSpecs } from '#lib/models/osrsbox-db-item.ts';

/** Something a wiki recipe takes. */
export type WantedIngredient = {
    name: string;
    amount: number;
    /** False for a tool. */
    consumed: boolean;
    /** Whether a stored ingredient, by its `_id`, is this one. */
    is: (itemId: string) => boolean;
};

/** A wiki recipe for the item being checked. */
export type WantedRecipe = {
    levels: { skillName: string; skillLevel: number }[];
    xp: { skillName: string; experienceAmount: number }[];
    ingredients: WantedIngredient[];
};

export type MissingFromRecipe = { recipeIndex: number; missing: WantedIngredient[] };

/** A stored recipe, and the one on the wiki that it is. */
export type RecipeMatch = { recipeIndex: number; recipe: WantedRecipe };

/** A recipe that could be several of the wiki's, with what it would lack to be each of them. */
export type UnclearRecipe = { recipeIndex: number; options: WantedIngredient[][] };

const levelsKey = (levels: WantedRecipe['levels']) =>
    levels
        .map(({ skillName, skillLevel }) => `${skillName.trim().toLowerCase()}:${skillLevel}`)
        .sort()
        .join();

/** Whether a stored recipe gives the wiki's XP, even if that was stored cut off at a comma. */
function givesXpOf(stored: GameItemCreationSpecs, { xp }: WantedRecipe): boolean {
    const own = correctMisreadXp(stored.experienceGranted ?? [], xp);
    return xp.every(({ skillName, experienceAmount }) =>
        own.some((it) => it.skillName === skillName && it.experienceAmount === experienceAmount),
    );
}

const ingredientsKey = (ingredients: WantedIngredient[]) =>
    ingredients
        .map(({ name, amount }) => `${name}:${amount}`)
        .sort()
        .join();

/**
 * What a stored recipe lacks to be the wiki's.
 * @returns The missing ingredients, or null when the stored recipe isn't this one: other levels, or
 * something in it that the wiki's doesn't take.
 */
function missingFrom(stored: GameItemCreationSpecs, wanted: WantedRecipe): WantedIngredient[] | null {
    if (levelsKey(stored.requiredSkills ?? []) !== levelsKey(wanted.levels)) return null;

    const unclaimed = [...wanted.ingredients];
    for (const ingredient of stored.ingredients ?? []) {
        const match = unclaimed.findIndex(
            ({ is, amount, consumed }) =>
                amount === ingredient.amount &&
                consumed === (ingredient.consumedDuringCreation !== false) &&
                is(String(ingredient.item)),
        );
        if (match < 0) return null;
        unclaimed.splice(match, 1);
    }
    return unclaimed;
}

/**
 * Finds the stored recipes of one item that lack an ingredient.
 *
 * Complete recipes claim their match first. Each one left is paired with a wiki recipe it is a part of,
 * and only when there's no doubt which: a recipe that could be part of more wiki recipes than there are
 * stored ones like it is reported as unclear instead, with the options no recipe before it took first.
 * @param stored - The item's stored recipes.
 * @param wanted - The wiki's recipes for the same item.
 * @returns The recipes that lack something, those that match none on the wiki, and which of the wiki's each
 * of the others is.
 */
export function findMissingIngredients(
    stored: GameItemCreationSpecs[],
    wanted: WantedRecipe[],
): { incomplete: MissingFromRecipe[]; unclear: UnclearRecipe[]; unknown: number[]; matches: RecipeMatch[] } {
    const free = new Set(wanted);
    const matches: RecipeMatch[] = [];
    const candidates = new Map<number, Map<WantedRecipe, WantedIngredient[]>>();
    const unknown: number[] = [];

    stored.forEach((spec, index) => {
        const complete = [...free].filter((recipe) => missingFrom(spec, recipe)?.length === 0);
        const match = complete.find((recipe) => givesXpOf(spec, recipe)) ?? complete[0];
        if (match) {
            free.delete(match);
            matches.push({ recipeIndex: index, recipe: match });
        } else {
            candidates.set(index, new Map());
        }
    });

    for (const [index, options] of candidates) {
        for (const recipe of free) {
            const missing = missingFrom(stored[index], recipe);
            if (missing) options.set(recipe, missing);
        }
        if (!options.size) {
            unknown.push(index);
            candidates.delete(index);
        }
    }

    const incomplete: MissingFromRecipe[] = [];
    const unclear: UnclearRecipe[] = [];
    const claimed = new Set<WantedRecipe>();
    for (const [index, options] of candidates) {
        const rivals = [...candidates.values()].filter((other) => [...options.keys()].some((key) => other.has(key)));
        const choice = [...options].find(([recipe]) => !claimed.has(recipe));
        const different = new Set([...options.values()].map(ingredientsKey));
        if (!choice || different.size > rivals.length) {
            const taken = (recipe: WantedRecipe) => Number(claimed.has(recipe));
            const byLikelihood = [...options].toSorted(([a], [b]) => taken(a) - taken(b));
            claimed.add(byLikelihood[0][0]);
            unclear.push({ recipeIndex: index, options: byLikelihood.map(([, missing]) => missing) });
            continue;
        }
        claimed.add(choice[0]);
        incomplete.push({ recipeIndex: index, missing: choice[1] });
        matches.push({ recipeIndex: index, recipe: choice[0] });
    }

    return { incomplete, unclear, unknown, matches };
}
