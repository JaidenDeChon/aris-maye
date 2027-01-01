/**
 * Tells the recipes that make an item from the others on its wiki page.
 *
 * A page can explain how to make an item one step at a time, with a recipe for each half-made version on
 * the way. Sanfew serum's page starts with two mixtures that aren't the serum yet. Stored on the serum,
 * the first of those looked like the serum's own recipe, for a fraction of what it takes.
 */
import type { SkillLevelDesignation } from '#lib/models/osrsbox-db-item.ts';
import { nameKey } from '#lib/helpers/wiki-ingredient-names.ts';
import { makesAnotherDose } from '#lib/helpers/wiki-recipe-output.ts';

/** The parts of a wiki recipe that tell which item it makes, and from what. */
export type PageRecipe = {
    makes: string[];
    levels: SkillLevelDesignation[];
    materials: string[];
};

/** The item whose page it is. */
export type PageOwner = {
    /** Its in-game name, and its wiki name when that differs. */
    names: string[];
    /** Which version of the page it is, on a page with several. */
    wikiVersion?: string | null;
};

const levelsKey = (levels: SkillLevelDesignation[]) =>
    levels
        .map(({ skillName, skillLevel }) => `${nameKey(skillName)}:${skillLevel}`)
        .sort()
        .join();

/** A page's recipes, each list in the wiki's order. */
export type SortedRecipes<Recipe> = {
    /** Make the item, starting from nothing half-made. */
    fromScratch: Recipe[];
    /** Make the item from a half-made version the page explains too. That version often has no price. */
    fromHalfMade: Recipe[];
    /** Make something else. */
    others: Recipe[];
};

/**
 * Sorts a page's recipes by whether they make the item.
 *
 * When none of them makes it by name, they all count as making it: the wiki may well call it something
 * else. One for another dose of the same potion counts too, since it can be poured into this one, unless
 * the page has the same recipe for this dose.
 * @param owner - The item whose page it is.
 * @param recipes - The recipes on the page.
 * @param describe - Reads what's needed from a recipe.
 */
export function sortPageRecipes<Recipe>(
    owner: PageOwner,
    recipes: Recipe[],
    describe: (recipe: Recipe) => PageRecipe,
): SortedRecipes<Recipe> {
    const ownNames = new Set(owner.names.map(nameKey));
    const described = recipes.map((recipe) => ({ recipe, ...describe(recipe) }));

    const isNamed = ({ makes }: PageRecipe) => makes.some((name) => ownNames.has(nameKey(name)));
    const named = described.filter(isNamed);
    if (!named.length) return { fromScratch: recipes, fromHalfMade: [], others: [] };

    const namedLevels = new Set(named.map(({ levels }) => levelsKey(levels)));
    const isOwn = (recipe: PageRecipe) =>
        isNamed(recipe) || (makesAnotherDose(owner, recipe) && !namedLevels.has(levelsKey(recipe.levels)));
    const own = described.filter(isOwn);
    const others = described.filter((recipe) => !isOwn(recipe));

    const halfMade = new Set(others.flatMap(({ makes }) => makes.map(nameKey)));
    const startsHalfMade = ({ materials }: PageRecipe) => materials.some((name) => halfMade.has(nameKey(name)));

    const recipesOf = (found: typeof described) => found.map(({ recipe }) => recipe);
    return {
        fromScratch: recipesOf(own.filter((recipe) => !startsHalfMade(recipe))),
        fromHalfMade: recipesOf(own.filter(startsHalfMade)),
        others: recipesOf(others),
    };
}
