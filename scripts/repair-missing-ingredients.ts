// repair-missing-ingredients.ts
//
// Adds the ingredients that stored recipes lack, notes the ones our data doesn't have, and corrects XP that
// was stored too low.
//
// The importer looks ingredients up by name, and used to leave out any it didn't find. So a recipe read
// after the game renamed an ingredient, but before our data had the new name, was stored without it:
// Dragon javelins were priced as if they took only the shafts. This compares every stored recipe with
// the wiki's, and matches ingredients by item number, which a rename doesn't change. An ingredient that's
// newer than our data can't be added, so its name is kept on the recipe, and the site shows what the
// recipe costs as unknown.
//
// It also corrects the XP of recipes that give 1,000 or more. The importer used to stop reading at the comma,
// so 2,000 was stored as 2.
//
//   bun run repair-missing-ingredients -- --db=osrsbox-dev            # lists what it would change
//   bun run repair-missing-ingredients -- --db=osrsbox-dev --apply    # changes it
//
// Before writing, it saves the recipes it's about to change to scripts/creationSpecs-<db>-<time>.jsonl,
// which `restore-creation-specs` puts back. A recipe that changed since it was read is left alone, and
// anything that fails ends the run with exit code 1.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { computeTreeMinSkills } from '../src/lib/helpers/creation-tree-skills';
import { pickPreferredItem } from '../src/lib/helpers/item-preference';
import {
    findMissingIngredients,
    type WantedIngredient,
    type WantedRecipe,
} from '../src/lib/helpers/missing-ingredients';
import { correctMisreadXp } from '../src/lib/helpers/misread-xp';
import { hasEveryIngredient, missingIngredients } from '../src/lib/helpers/recipe-completeness';
import { buildIngredientLookupCandidates, nameKey, withoutSection } from '../src/lib/helpers/wiki-ingredient-names';
import { deriveWikiPageIdentity } from '../src/lib/helpers/wiki-page-title';
import type { GameItemCreationSpecs } from '../src/lib/models/osrsbox-db-item';
import {
    fetchWikiItems,
    fetchWikiRecipes,
    indexItemNumbers,
    indexItemPages,
    itemNumbersForName,
    pickByNumber,
    type WikiItemRow,
    type WikiRecipe,
} from './osrs-wiki-bucket';
import { backUpRecipes, mongoUri, parseRepairArgs } from './repair-cli';

type StoredItem = {
    _id: mongoose.Types.ObjectId;
    id: number;
    name: string;
    wiki_name?: string | null;
    wiki_url?: string | null;
    duplicate?: boolean;
    placeholder?: boolean;
    noted?: boolean;
    tradeable_on_ge?: boolean;
    creationSpecs?: GameItemCreationSpecs[];
};

/** An ingredient a recipe lacks, with the item to add, or null when our data doesn't have it. */
export type MissingIngredient = { name: string; amount: number; consumed: boolean; item: StoredItem | null };

/** Something a recipe uses up that our data doesn't have, so all we can keep is its name. */
const isUnlinked = ({ item, consumed }: MissingIngredient) => consumed && !item;

export type RecipeRepair = { item: StoredItem; recipeIndex: number; missing: MissingIngredient[] };

/** A recipe whose XP was stored too low, with what it really gives. */
export type XpCorrection = {
    item: StoredItem;
    recipeIndex: number;
    experienceGranted: GameItemCreationSpecs['experienceGranted'];
};

export type RepairPlan = {
    /** Recipes lacking something, whether or not our data has the item to add. */
    incomplete: RecipeRepair[];
    /** Recipes that lack something, where the wiki has several they could be. */
    unclear: { item: StoredItem; recipeIndex: number }[];
    /** Recipes whose XP was stored too low. */
    misreadXp: XpCorrection[];
    /** How many stored recipes were compared. */
    compared: number;
    /** How many of those match nothing on the wiki, so nothing can be said about them. */
    unmatched: number;
};

/** A stored recipe as it was read, and as it should be. */
type RecipeChange = {
    item: StoredItem;
    recipeIndex: number;
    before: GameItemCreationSpecs;
    after: GameItemCreationSpecs;
};

const ITEM_FIELDS = {
    _id: 1,
    id: 1,
    name: 1,
    wiki_name: 1,
    wiki_url: 1,
    duplicate: 1,
    placeholder: 1,
    noted: 1,
    tradeable_on_ge: 1,
    creationSpecs: 1,
};

function groupBy<Key, Value>(values: Value[], keysOf: (value: Value) => Key[]): Map<Key, Value[]> {
    const groups = new Map<Key, Value[]>();
    for (const value of values) {
        for (const key of new Set(keysOf(value))) {
            const group = groups.get(key);
            if (group) group.push(value);
            else groups.set(key, [value]);
        }
    }
    return groups;
}

const namesOf = (item: StoredItem) => [item.name, item.wiki_name].filter((name) => name != null).map(nameKey);

/**
 * Compares every stored recipe with the wiki's.
 * @param items - Every item, with its recipes.
 * @param recipes - Every recipe on the wiki.
 * @param wikiItems - Every item on the wiki.
 */
export function planRepairs(items: StoredItem[], recipes: WikiRecipe[], wikiItems: WikiItemRow[]): RepairPlan {
    const numbers = indexItemNumbers(wikiItems);
    const pages = indexItemPages(wikiItems);
    const itemsByName = groupBy(items, namesOf);
    const itemsByNumber = groupBy(items, (item) => [item.id]);
    const itemsById = new Map(items.map((item) => [String(item._id), item]));
    const recipesByPage = groupBy(recipes, (recipe) => [nameKey(recipe.page)]);

    /** Finds a wiki ingredient the way the importer does: by name, then by item number. */
    const resolve = (names: string[], itemNumbers: readonly number[]): StoredItem | null => {
        for (const name of names) {
            const named = pickPreferredItem(itemsByName.get(name) ?? []);
            if (named) return named;
        }
        return pickByNumber(
            itemNumbers,
            itemNumbers.flatMap((number) => itemsByNumber.get(number) ?? []),
        );
    };

    /**
     * The names an ingredient can go by, stopping at the first one we have an item for. "Bronze bolts (unf)"
     * could be written "Bronze bolts", but not when both are items of their own.
     */
    const namesUpToOurs = (names: string[]): string[] => {
        const ours = names.findIndex((name) => itemsByName.has(name));
        return ours < 0 ? names : names.slice(0, ours + 1);
    };

    const resolved = new Map<WantedIngredient, StoredItem | null>();
    const want = (name: string, amount: number, consumed: boolean): WantedIngredient[] => {
        const { candidates, ignore } = buildIngredientLookupCandidates(name);
        if (ignore) return [];
        const itemNumbers = itemNumbersForName(numbers, name);
        const names = namesUpToOurs(candidates.map(nameKey));
        const wanted: WantedIngredient = {
            name,
            amount,
            consumed,
            is: (itemId) => {
                const item = itemsById.get(itemId);
                return (
                    item !== undefined &&
                    (itemNumbers.includes(item.id) || namesOf(item).some((own) => names.includes(own)))
                );
            },
        };
        resolved.set(wanted, resolve(names, itemNumbers));
        return [wanted];
    };
    const wantedRecipes = new Map<WikiRecipe, WantedRecipe>(
        recipes.map((recipe) => [
            recipe,
            {
                levels: recipe.levels,
                xp: recipe.xp,
                ingredients: [
                    ...recipe.materials.flatMap(({ name, quantity }) => want(name, quantity, true)),
                    ...recipe.tools.flatMap((tool) => want(tool, 1, false)),
                ],
            },
        ]),
    );

    /**
     * The recipes as they'd be stored for an item. As in the importer, one that takes the item itself makes
     * a variant of it, and a tool that is the item itself doesn't count.
     */
    const asStoredFor = (item: StoredItem, found: WikiRecipe[]): WantedRecipe[] => {
        const isItself = ({ is }: WantedIngredient) => is(String(item._id));
        return found
            .map((recipe) => wantedRecipes.get(recipe)!)
            .filter(({ ingredients }) => !ingredients.some((wanted) => wanted.consumed && isItself(wanted)))
            .map((recipe) => ({ ...recipe, ingredients: recipe.ingredients.filter((it) => !isItself(it)) }));
    };

    /**
     * The recipes on an item's own wiki page, which is where the importer gets them. Another page can have
     * recipes for something else of the same name: a flat-packed cape rack takes only planks and gold leaf,
     * and the built one takes a lesser cape rack too.
     */
    const recipesOnPageOf = (item: StoredItem): WikiRecipe[] => {
        const page = pages.get(item.id) ?? deriveWikiPageIdentity(item).wikiPageTitle ?? item.name;
        return recipesByPage.get(nameKey(page)) ?? [];
    };

    const makes = (recipe: WikiRecipe, item: StoredItem) =>
        namesOf(item).includes(nameKey(recipe.makes)) || itemNumbersForName(numbers, recipe.makes).includes(item.id);

    /**
     * Compares an item's recipes with those that make it, and any left with the others on its page, which
     * is where those of a potion's other doses are.
     */
    const compare = (item: StoredItem, stored: GameItemCreationSpecs[]) => {
        const onPage = recipesOnPageOf(item);
        const making = onPage.filter((recipe) => makes(recipe, item));
        const others = onPage.filter((recipe) => !makes(recipe, item));

        const first = findMissingIngredients(stored, asStoredFor(item, making));
        const second = findMissingIngredients(
            first.unknown.map((index) => stored[index]),
            asStoredFor(item, others),
        );
        return {
            incomplete: [
                ...first.incomplete,
                ...second.incomplete.map((it) => ({ ...it, recipeIndex: first.unknown[it.recipeIndex] })),
            ],
            unclear: [
                ...first.unclear,
                ...second.unclear.map((it) => ({ ...it, recipeIndex: first.unknown[it.recipeIndex] })),
            ],
            unknown: second.unknown,
            matches: [
                ...first.matches,
                ...second.matches.map((it) => ({ ...it, recipeIndex: first.unknown[it.recipeIndex] })),
            ],
        };
    };

    const withItem = (wanted: WantedIngredient): MissingIngredient => ({
        name: wanted.name,
        amount: wanted.amount,
        consumed: wanted.consumed,
        item: resolved.get(wanted) ?? null,
    });

    const plan: RepairPlan = { incomplete: [], unclear: [], misreadXp: [], compared: 0, unmatched: 0 };
    for (const item of items) {
        const stored = item.creationSpecs ?? [];
        if (!stored.length) continue;

        const { incomplete, unclear, unknown, matches } = compare(item, stored);
        plan.compared += stored.length;
        plan.unmatched += unknown.length;
        for (const { recipeIndex, missing } of incomplete) {
            plan.incomplete.push({ item, recipeIndex, missing: missing.map(withItem) });
        }
        for (const { recipeIndex, options } of unclear) {
            // Whichever of them it is, it lacks something it uses up, so what it costs is unknown. Name the
            // first that could be why it was left out, and link nothing, since that would be a guess.
            const usedUp = options.map((option) => option.filter(({ consumed }) => consumed).map(withItem));
            if (usedUp.every(({ length }) => length)) {
                const likeliest = usedUp.find((missing) => missing.some(isUnlinked)) ?? usedUp[0];
                plan.incomplete.push({
                    item,
                    recipeIndex,
                    missing: likeliest.map((it) => ({ ...it, item: null })),
                });
            } else {
                plan.unclear.push({ item, recipeIndex });
            }
        }

        for (const { recipeIndex, recipe } of matches) {
            const xp = stored[recipeIndex].experienceGranted ?? [];
            const experienceGranted = correctMisreadXp(xp, recipe.xp);
            if (experienceGranted !== xp) plan.misreadXp.push({ item, recipeIndex, experienceGranted });
        }

        // A recipe that has everything by now can still say it lacks something.
        const unsettled = new Set([...unknown, ...[...incomplete, ...unclear].map((it) => it.recipeIndex)]);
        stored.forEach((spec, recipeIndex) => {
            if (unsettled.has(recipeIndex) || hasEveryIngredient(spec)) return;
            plan.incomplete.push({ item, recipeIndex, missing: [] });
        });
    }
    return plan;
}

/** A recipe with what our data has added to it, and the names of what it doesn't have. */
function repairRecipe(spec: GameItemCreationSpecs, missing: MissingIngredient[]): GameItemCreationSpecs {
    const added = missing.flatMap(({ item, amount, consumed }) =>
        item ? [{ consumedDuringCreation: consumed, amount, item: item._id }] : [],
    );
    const unlinked = missing.filter(isUnlinked).map(({ name, amount }) => ({ name: withoutSection(name), amount }));
    if (!added.length && Bun.deepEquals(unlinked, missingIngredients(spec))) return spec;

    return {
        ...spec,
        ingredients: added.length ? [...(spec.ingredients ?? []), ...added] : spec.ingredients,
        missingIngredients: unlinked.length ? unlinked : undefined,
    };
}

/**
 * Turns a plan into the recipes to write.
 *
 * What a recipe needs a player to have trained depends on its ingredients, all the way down, so those
 * levels are worked out again. They're only changed where the added ingredients make a difference.
 */
export function changesFor(items: StoredItem[], plan: RepairPlan): RecipeChange[] {
    const before = new Map(items.map((item) => [String(item._id), item.creationSpecs ?? []]));
    const after = new Map(before);
    const change = (
        { item, recipeIndex }: { item: StoredItem; recipeIndex: number },
        repair: (spec: GameItemCreationSpecs) => GameItemCreationSpecs,
    ) => {
        const key = String(item._id);
        after.set(
            key,
            after.get(key)!.map((spec, index) => (index === recipeIndex ? repair(spec) : spec)),
        );
    };
    for (const repair of plan.incomplete) change(repair, (spec) => repairRecipe(spec, repair.missing));
    for (const correction of plan.misreadXp) {
        change(correction, (spec) => ({ ...spec, experienceGranted: correction.experienceGranted }));
    }

    const levelsBefore = computeTreeMinSkills(before).levels;
    const levelsAfter = computeTreeMinSkills(after).levels;

    return items.flatMap((item) => {
        const key = String(item._id);
        return before.get(key)!.flatMap((spec, recipeIndex) => {
            const repaired = after.get(key)![recipeIndex];
            const levels = levelsAfter.get(key)![recipeIndex];
            const sameLevels = Bun.deepEquals(levels, levelsBefore.get(key)![recipeIndex]);
            if (repaired === spec && sameLevels) return [];
            return [
                {
                    item,
                    recipeIndex,
                    before: spec,
                    after: sameLevels ? repaired : { ...repaired, treeMinSkills: levels },
                },
            ];
        });
    });
}

/** Writes the fields that differ, so nothing else on the recipe is touched. */
function updateFor({ recipeIndex, before, after }: RecipeChange) {
    const changed = (['ingredients', 'experienceGranted', 'treeMinSkills', 'missingIngredients'] as const).filter(
        (field) => after[field] !== before[field],
    );
    const pathsTo = (fields: typeof changed) =>
        Object.fromEntries(fields.map((field) => [`creationSpecs.${recipeIndex}.${field}`, after[field]]));
    const kept = changed.filter((field) => after[field] !== undefined);
    const dropped = changed.filter((field) => after[field] === undefined);
    return {
        ...(kept.length ? { $set: pathsTo(kept) } : {}),
        ...(dropped.length ? { $unset: pathsTo(dropped) } : {}),
    };
}

function report(plan: RepairPlan, changes: RecipeChange[], say: (line: string) => void): void {
    const describe = ({ amount, name }: MissingIngredient) => `${amount} x ${name}`;
    const recipeName = ({ item, recipeIndex }: { item: StoredItem; recipeIndex: number }) =>
        `${item.name} (item ${item.id}, recipe ${recipeIndex + 1} of ${item.creationSpecs?.length})`;
    const list = (heading: string, lines: string[]) => {
        say(`${lines.length} ${heading}`);
        for (const line of lines) say(`  ${line}`);
    };

    say(`Compared ${plan.compared} recipes with the wiki. ${plan.unmatched} of them match no recipe there.`);
    list(
        'recipe(s) lack an ingredient our data has:',
        plan.incomplete.flatMap((repair) => {
            const found = repair.missing.filter(({ item }) => item);
            return found.length ? [`${recipeName(repair)}: add ${found.map(describe).join(', ')}`] : [];
        }),
    );
    list(
        "recipe(s) lack an ingredient our data doesn't have, so what they cost is unknown:",
        plan.incomplete.flatMap((repair) => {
            const unknown = repair.missing.filter(isUnlinked);
            return unknown.length ? [`${recipeName(repair)}: ${unknown.map(describe).join(', ')}`] : [];
        }),
    );
    const describeXp = (xp: GameItemCreationSpecs['experienceGranted'] = []) =>
        xp.map(({ experienceAmount, skillName }) => `${experienceAmount} ${skillName}`).join(', ');
    list(
        'recipe(s) have their XP stored too low:',
        plan.misreadXp.map((correction) => {
            const stored = correction.item.creationSpecs?.[correction.recipeIndex].experienceGranted;
            return `${recipeName(correction)}: ${describeXp(stored)} to ${describeXp(correction.experienceGranted)}`;
        }),
    );
    list('recipe(s) could be more than one on the wiki, and were left alone:', plan.unclear.map(recipeName));

    const repaired = new Set(
        [...plan.incomplete, ...plan.misreadXp].map(({ item, recipeIndex }) => item.creationSpecs?.[recipeIndex]),
    );
    const levelsOnly = changes.filter(({ before }) => !repaired.has(before));
    if (levelsOnly.length) {
        list('other recipe(s) need different skill levels because of that:', levelsOnly.map(recipeName));
    }
}

export type RepairOptions = { apply: boolean; backupDir: string; say?: (line: string) => void };

/**
 * Finds the stored recipes that lack an ingredient or have their XP too low, lists them and, with `apply`,
 * adds what's missing, or notes that our data doesn't have it, and corrects the XP.
 * @returns The plan, and how many recipes were written.
 */
export async function repairMissingIngredients(
    db: mongoose.mongo.Db,
    { apply, backupDir, say = console.log }: RepairOptions,
): Promise<{ plan: RepairPlan; written: number }> {
    const collection = db.collection<StoredItem>('items');
    // The wiki first: without it there's nothing to compare, and nothing has been touched yet. One read
    // after the other, so a wiki that's down isn't asked again once the first has failed.
    const wikiItems = await fetchWikiItems();
    const recipes = await fetchWikiRecipes();
    const items = await collection.find({}, { projection: ITEM_FIELDS }).sort({ id: 1 }).toArray();
    if (!items.length) throw new Error(`No items in ${db.databaseName}.`);

    const plan = planRepairs(items, recipes, wikiItems);
    const changes = changesFor(items, plan);
    report(plan, changes, say);

    if (!apply || !changes.length) {
        say(changes.length ? 'Nothing written. Pass --apply to make these changes.' : 'Nothing to change.');
        return { plan, written: 0 };
    }

    backUpRecipes([...new Set(changes.map(({ item }) => item))], { dbName: db.databaseName, backupDir, say });

    const { matchedCount } = await collection.bulkWrite(
        changes.map((change) => ({
            updateOne: {
                filter: {
                    _id: change.item._id,
                    [`creationSpecs.${change.recipeIndex}.ingredients`]: change.before.ingredients,
                },
                update: updateFor(change),
            },
        })),
    );
    say(`Wrote ${matchedCount} of ${changes.length} recipe(s).`);
    if (matchedCount < changes.length) {
        throw new Error('Some recipes changed while this ran and were left alone. Run it again to repair them.');
    }
    return { plan, written: matchedCount };
}

async function main() {
    const { apply, dbName } = parseRepairArgs(process.argv.slice(2));
    console.log(`${apply ? 'Repairing' : 'Checking'} ${dbName}, reading the wiki first...`);
    const connection = await mongoose.createConnection(mongoUri(dbName), { dbName }).asPromise();
    try {
        await repairMissingIngredients(connection.db!, {
            apply,
            backupDir: path.dirname(fileURLToPath(import.meta.url)),
        });
    } finally {
        await connection.close();
    }
}

if (import.meta.main) {
    main().catch((error) => {
        console.error(`Stopped: ${error instanceof Error ? error.message : error}`);
        process.exit(1);
    });
}
