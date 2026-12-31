import type mongoose from 'mongoose';
import { withoutSection } from '../src/lib/helpers/wiki-ingredient-names';
import type { GameItemCreationIngredient, MissingIngredient } from '../src/lib/models/osrsbox-db-item';
import type { CreationMethod } from './osrs-wiki-creation';

/** What looking a wiki ingredient up gives: our item, nothing, or that it isn't one to look for. */
export type ResolvedIngredient = { itemId: mongoose.Types.ObjectId | null; ignored: boolean };

export type LinkedMaterials = {
    ingredients: GameItemCreationIngredient[];
    /** What the recipe uses up that we have no item for. Stored without it, a recipe looks cheaper than it is. */
    missingIngredients: MissingIngredient[];
    /** Whether the recipe takes the item it's for. */
    consumesOwner: boolean;
};

/** Links each of a wiki recipe's materials to our item for it. */
export async function linkMaterials(
    materials: CreationMethod['materials'],
    ownerId: mongoose.Types.ObjectId,
    resolve: (name: string) => Promise<ResolvedIngredient>,
): Promise<LinkedMaterials> {
    const linked: LinkedMaterials = { ingredients: [], missingIngredients: [], consumesOwner: false };
    for (const { item, quantity, consumed } of materials) {
        const { itemId, ignored } = await resolve(item.name);
        if (ignored) continue;
        if (!itemId) {
            if (consumed) linked.missingIngredients.push({ name: withoutSection(item.name), amount: quantity });
        } else if (itemId.equals(ownerId)) {
            linked.consumesOwner = true;
        } else {
            linked.ingredients.push({ consumedDuringCreation: consumed, amount: quantity, item: itemId });
        }
    }
    return linked;
}
