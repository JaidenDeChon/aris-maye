// repair-missing-ingredients.ts
//
// Adds the ingredients that stored recipes lack, and changes nothing else.
//
// The importer looks ingredients up by name, and used to leave out any it didn't find. So a recipe read
// after the game renamed an ingredient, but before our data had the new name, was stored without it:
// Dragon javelins were priced as if they took only the shafts. This compares every stored recipe with
// the wiki's, and matches ingredients by item number, which a rename doesn't change.
//
//   bun run repair-missing-ingredients -- --db=osrsbox-dev            # lists what it would add
//   bun run repair-missing-ingredients -- --db=osrsbox-dev --apply    # adds it
//
// Before writing, it saves the recipes it's about to change to scripts/creationSpecs-<db>-<time>.jsonl,
// which `restore-creation-specs` puts back. A recipe that changed since it was read is left alone, and
// anything that fails ends the run with exit code 1.

import fs from 'node:fs';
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
import { buildIngredientLookupCandidates } from '../src/lib/helpers/wiki-ingredient-names';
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

// The driver's own bson: a separate `bson` install can be another major, and bson refuses to
// serialise values made by a different major (BSONVersionError).
const { EJSON } = mongoose.mongo.BSON;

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

export type RecipeRepair = { item: StoredItem; recipeIndex: number; missing: MissingIngredient[] };

export type RepairPlan = {
    /** Recipes lacking something, whether or not our data has the item to add. */
    incomplete: RecipeRepair[];
    /** Recipes that lack something, where the wiki has several they could be. */
    unclear: { item: StoredItem; recipeIndex: number }[];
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

const nameKey = (name: string) => name.trim().toLowerCase();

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

    const resolved = new Map<WantedIngredient, StoredItem | null>();
    const want = (name: string, amount: number, consumed: boolean): WantedIngredient[] => {
        const { candidates, ignore } = buildIngredientLookupCandidates(name);
        if (ignore) return [];
        const itemNumbers = itemNumbersForName(numbers, name);
        const names = candidates.map(nameKey);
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
            .map(({ levels, ingredients }) => ({ levels, ingredients: ingredients.filter((it) => !isItself(it)) }));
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
            unclear: [...first.unclear, ...second.unclear.map((index) => first.unknown[index])],
            unknown: second.unknown,
        };
    };

    const plan: RepairPlan = { incomplete: [], unclear: [], compared: 0, unmatched: 0 };
    for (const item of items) {
        const stored = item.creationSpecs ?? [];
        if (!stored.length) continue;

        const { incomplete, unclear, unknown } = compare(item, stored);
        plan.compared += stored.length;
        plan.unmatched += unknown.length;
        plan.unclear.push(...unclear.map((recipeIndex) => ({ item, recipeIndex })));
        for (const { recipeIndex, missing } of incomplete) {
            plan.incomplete.push({
                item,
                recipeIndex,
                missing: missing.map((wanted) => ({
                    name: wanted.name,
                    amount: wanted.amount,
                    consumed: wanted.consumed,
                    item: resolved.get(wanted) ?? null,
                })),
            });
        }
    }
    return plan;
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
    for (const { item, recipeIndex, missing } of plan.incomplete) {
        const added = missing.flatMap(({ item: ingredient, amount, consumed }) =>
            ingredient ? [{ consumedDuringCreation: consumed, amount, item: ingredient._id }] : [],
        );
        if (!added.length) continue;
        const key = String(item._id);
        after.set(
            key,
            after
                .get(key)!
                .map((spec, index) =>
                    index === recipeIndex ? { ...spec, ingredients: [...(spec.ingredients ?? []), ...added] } : spec,
                ),
        );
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

/** The fields that differ, so nothing else on the recipe is written. */
function fieldsToSet(recipeIndex: number, before: GameItemCreationSpecs, after: GameItemCreationSpecs) {
    const fields = (['ingredients', 'treeMinSkills'] as const).filter((field) => after[field] !== before[field]);
    return Object.fromEntries(fields.map((field) => [`creationSpecs.${recipeIndex}.${field}`, after[field]]));
}

/** Saves the recipes of the items about to change, in the form `restore-creation-specs` reads. */
function backUp(items: StoredItem[], file: string): void {
    const lines = items.map(({ _id, id, name, creationSpecs }) =>
        EJSON.stringify({ _id, id, name, creationSpecs }, { relaxed: false }),
    );
    // `wx` fails rather than writing over an earlier backup.
    fs.writeFileSync(file, `${lines.join('\n')}\n`, { encoding: 'utf8', flag: 'wx' });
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
        "recipe(s) lack an ingredient our data doesn't have, most likely an item newer than it:",
        plan.incomplete.flatMap((repair) => {
            const unknown = repair.missing.filter(({ item }) => !item);
            return unknown.length ? [`${recipeName(repair)}: ${unknown.map(describe).join(', ')}`] : [];
        }),
    );
    list('recipe(s) could be more than one on the wiki, and were left alone:', plan.unclear.map(recipeName));

    const levelsOnly = changes.filter(({ before, after }) => before.ingredients === after.ingredients);
    if (levelsOnly.length) {
        list('other recipe(s) need different skill levels because of that:', levelsOnly.map(recipeName));
    }
}

export type RepairOptions = { apply: boolean; backupDir: string; say?: (line: string) => void };

/**
 * Finds the stored recipes that lack an ingredient, lists them and, with `apply`, adds what's missing.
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
        say(changes.length ? 'Nothing written. Pass --apply to add them.' : 'Nothing to change.');
        return { plan, written: 0 };
    }

    const file = path.join(backupDir, `creationSpecs-${db.databaseName}-${Date.now()}.jsonl`);
    backUp([...new Set(changes.map(({ item }) => item))], file);
    say(`Saved the recipes as they were to ${file}`);
    say(`Undo with: bun run restore-creation-specs -- --db=${db.databaseName} --file=${file} --apply`);

    const { matchedCount } = await collection.bulkWrite(
        changes.map(({ item, recipeIndex, before, after }) => ({
            updateOne: {
                filter: { _id: item._id, [`creationSpecs.${recipeIndex}.ingredients`]: before.ingredients },
                update: { $set: fieldsToSet(recipeIndex, before, after) },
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
    const args = process.argv.slice(2);
    const unknown = args.filter((arg) => arg !== '--apply' && !arg.startsWith('--db='));
    if (unknown.length) throw new Error(`Unknown option(s): ${unknown.join(' ')}`);

    const user = process.env.VITE_MONGO_USERNAME;
    const pw = process.env.VITE_MONGO_PASSWORD;
    const cluster = process.env.VITE_MONGO_DB_CLUSTER_NAME;
    const host = process.env.VITE_MONGO_DB_HOST;
    if (!user || !pw || !cluster || !host) throw new Error('Missing MongoDB env vars.');

    const apply = args.includes('--apply');
    // Always named, never taken from .env: this writes, and one run is for dev and the next for prod.
    const dbName = args.find((arg) => arg.startsWith('--db='))?.slice('--db='.length);
    if (!dbName) throw new Error('Pass --db=<name>, for example --db=osrsbox-dev.');

    console.log(`${apply ? 'Repairing' : 'Checking'} ${dbName}, reading the wiki first...`);
    const connection = await mongoose
        .createConnection(`mongodb+srv://${user}:${pw}@${cluster}.${host}/${dbName}?retryWrites=true&w=majority`, {
            dbName,
        })
        .asPromise();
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
