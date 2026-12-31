import { OsrsboxItemModel } from '#lib/models/mongo-schemas/osrsbox-db-item-schema.ts';
import { MAX_ITEM_TREE_DEPTH } from '#lib/constants/item-tree.ts';
import { consumedIngredients, toBankRecipes, type PlannerDoc } from '#lib/helpers/bank-recipes.ts';
import { hasEveryIngredient } from '#lib/helpers/recipe-completeness.ts';
import { currencyItemNames } from '#lib/helpers/ingredient-price.ts';
import { INDEXABLE_ITEM_FILTER, getIronmanNatureRunePrice } from '#lib/services/game-item-mongo-service.server.ts';
import { keepOnePerName } from '#lib/seo/primary-item.ts';
import type { BankRecipes } from '#lib/models/bank-planner.ts';

const PLANNER_FIELDS = {
    id: 1,
    name: 1,
    stackable: 1,
    tradeable_on_ge: 1,
    cost: 1,
    highalch: 1,
    highPrice: 1,
    lowPrice: 1,
    'storePrices.shop': 1,
    'storePrices.firstPrice': 1,
    'storePrices.currency': 1,
    'creationSpecs.requiredSkills': 1,
    'creationSpecs.experienceGranted': 1,
    'creationSpecs.ingredients': 1,
    'creationSpecs.missingIngredients': 1,
} as const;

function findDocs(filter: Record<string, unknown>): Promise<PlannerDoc[]> {
    return OsrsboxItemModel.find(filter).select(PLANNER_FIELDS).lean<PlannerDoc[]>().exec();
}

/** Whether any of an item's recipes can be made from the items at hand. */
function isReachable(doc: PlannerDoc, available: ReadonlySet<string>): boolean {
    return (doc.creationSpecs ?? []).some((spec) => {
        const consumed = consumedIngredients(spec);
        return hasEveryIngredient(spec) && consumed.length > 0 && consumed.every(({ item }) => available.has(item));
    });
}

/**
 * Every recipe that can be made from a set of supplies, including the ones that need something
 * made along the way.
 *
 * It works outwards: find the recipes that use a supply, keep those with nothing missing, count what
 * they make as available too, and look again. How many of each the player has doesn't matter here,
 * so quantities stay in the browser. Coins always count as available, because a fee is a cost
 * rather than a supply.
 * @param supplyIds - Item ids, already checked to be whole numbers and no more than
 * `MAX_PLANNER_SUPPLIES` of them.
 * @param ironman - Whether to value items the Ironman way.
 */
export async function getBankRecipes(supplyIds: number[], ironman: boolean): Promise<BankRecipes> {
    const [supplies, currency, natureRunePrice] = await Promise.all([
        findDocs({ id: { $in: supplyIds } }),
        findDocs({ name: { $in: [...currencyItemNames] }, ...INDEXABLE_ITEM_FILTER }),
        ironman ? getIronmanNatureRunePrice() : null,
    ]);

    const available = new Set([...supplies, ...currency].map((doc) => String(doc._id)));
    const reached = new Map<string, PlannerDoc>();
    const waiting = new Map<string, PlannerDoc>();

    let newlyAvailable = supplies.map((doc) => doc._id);
    for (let depth = 0; depth < MAX_ITEM_TREE_DEPTH && newlyAvailable.length; depth++) {
        const candidates = await findDocs({
            'creationSpecs.ingredients.item': { $in: newlyAvailable },
            ...INDEXABLE_ITEM_FILTER,
            stacked: null,
        });
        for (const doc of candidates) {
            if (!reached.has(String(doc._id))) waiting.set(String(doc._id), doc);
        }

        newlyAvailable = [];
        for (const [ref, doc] of [...waiting].filter(([, doc]) => isReachable(doc, available))) {
            waiting.delete(ref);
            reached.set(ref, doc);
            if (!available.has(ref)) newlyAvailable.push(doc._id);
        }
        for (const ref of newlyAvailable) available.add(String(ref));
    }

    // Minigame copies of an item share its name and recipe. One of each is enough.
    const kept = new Set(keepOnePerName([...reached.values()]));
    const made = [...reached.values()].filter((doc) => kept.has(doc.id));
    const docs = new Map([...supplies, ...currency, ...made].map((doc) => [String(doc._id), doc]));
    return toBankRecipes(
        [...docs.values()],
        natureRunePrice === null ? { ironman: false } : { ironman: true, natureRunePrice },
    );
}
