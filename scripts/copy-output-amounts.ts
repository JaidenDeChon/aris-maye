/**
 * Copies how many items each recipe makes from one database to another, and changes nothing else.
 *
 * This is the prod step of `promote-db -- --outputs-only`. `copy-osrsbox-db.ts` replaces every
 * collection, so it would also put dev's prices, item edits and cached pages over prod's.
 */
import type mongoose from 'mongoose';
import { matchOutputAmounts } from '../src/lib/helpers/wiki-recipe-output';
import type { GameItemCreationSpecs } from '../src/lib/models/osrsbox-db-item';

type RecipeItem = { _id: mongoose.Types.ObjectId; name?: string; creationSpecs: GameItemCreationSpecs[] };

export type CopyOutputAmountsResult = {
    /** Items whose amounts were, or on a dry run would be, changed. */
    changed: number;
    /** Items that already had the same amounts. */
    unchanged: number;
    /** Names of the items with a recipe whose amount the source doesn't have. */
    unknown: string[];
};

const WRITE_BATCH_SIZE = 500;
const HAS_RECIPE = { 'creationSpecs.0': { $exists: true } };
const RECIPE_FIELDS = { _id: 1, name: 1, creationSpecs: 1 };

/**
 * The fields to set so each recipe makes as many as its match in the source, leaving out those that already do.
 * @param target - The item's recipes in the database being filled in.
 * @param source - The same item's recipes in the database that has the amounts.
 */
export function outputAmountUpdate(
    target: GameItemCreationSpecs[],
    source: GameItemCreationSpecs[],
): { set: Record<string, number>; unknown: number } {
    const amounts = matchOutputAmounts(target, source);
    const set: Record<string, number> = {};
    amounts.forEach((amount, index) => {
        if (amount !== undefined && amount !== target[index].outputAmount) {
            set[`creationSpecs.${index}.outputAmount`] = amount;
        }
    });
    return { set, unknown: amounts.filter((amount) => amount === undefined).length };
}

/**
 * Copies the amounts for every item both databases have. Items are paired by `_id`, which the databases share.
 * @param source - The database that has the amounts.
 * @param target - The database to fill in.
 * @param dryRun - Counts what would change, without writing it.
 */
export async function copyOutputAmounts(
    source: mongoose.mongo.Db,
    target: mongoose.mongo.Db,
    dryRun: boolean,
): Promise<CopyOutputAmountsResult> {
    const recipesIn = (db: mongoose.mongo.Db) =>
        db.collection<RecipeItem>('items').find(HAS_RECIPE, { projection: RECIPE_FIELDS });

    const sourceRecipes = new Map<string, GameItemCreationSpecs[]>();
    for await (const item of recipesIn(source)) sourceRecipes.set(String(item._id), item.creationSpecs);

    const result: CopyOutputAmountsResult = { changed: 0, unchanged: 0, unknown: [] };
    let writes: mongoose.mongo.AnyBulkWriteOperation<RecipeItem>[] = [];
    const flush = async () => {
        if (writes.length && !dryRun) {
            await target.collection<RecipeItem>('items').bulkWrite(writes, { ordered: false });
        }
        writes = [];
    };

    for await (const item of recipesIn(target)) {
        const { set, unknown } = outputAmountUpdate(item.creationSpecs, sourceRecipes.get(String(item._id)) ?? []);
        if (unknown) result.unknown.push(item.name ?? String(item._id));
        if (!Object.keys(set).length) {
            result.unchanged += 1;
            continue;
        }
        result.changed += 1;
        writes.push({ updateOne: { filter: { _id: item._id }, update: { $set: set } } });
        if (writes.length >= WRITE_BATCH_SIZE) await flush();
    }
    await flush();

    return result;
}
