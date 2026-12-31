/**
 * Whether we have everything a recipe uses up.
 *
 * An ingredient that is newer than our item data, or that isn't an item, such as reward points, can't be
 * linked or priced. The importer keeps its name on the recipe instead. A recipe with any costs more than
 * the ingredients we do have, so its cost and profit are unknown, and supplies can't be known to cover it.
 */
import type { GameItemCreationSpecs, MissingIngredient } from '#lib/models/osrsbox-db-item.ts';

type Recipe = Pick<GameItemCreationSpecs, 'missingIngredients'>;

/** What a recipe uses up that our item data doesn't have. */
export function missingIngredients(recipe: Partial<Recipe> | null | undefined): MissingIngredient[] {
    return recipe?.missingIngredients ?? [];
}

/** Whether our item data has everything a recipe uses up. */
export function hasEveryIngredient(recipe: Partial<Recipe> | null | undefined): boolean {
    return missingIngredients(recipe).length === 0;
}

/**
 * `hasEveryIngredient` as an aggregation expression.
 * @param recipePath - Path of the recipe, such as `$primarySpec`.
 */
export function hasEveryIngredientExpr(recipePath: string): Record<string, unknown> {
    return { $eq: [{ $ifNull: [`${recipePath}.missingIngredients`, []] }, []] };
}
