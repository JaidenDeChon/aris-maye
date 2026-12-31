// repair-half-made-recipes.ts
//
// Removes the stored recipes that make something other than their item.
//
// Some wiki pages explain an item one step at a time, with a recipe for each half-made version. The importer
// used to store those on the finished item as well. The site shows an item's first recipe, so a Sanfew serum
// was priced as if a super restore and unicorn horn dust were all it takes.
//
// It also used to store the recipe of another item with the same name when an item's own page had none. The
// game has a Dragon key that can't be obtained, and it got the recipe of the one that can.
//
//   bun run repair-half-made-recipes -- --db=osrsbox-dev            # lists what it would remove
//   bun run repair-half-made-recipes -- --db=osrsbox-dev --apply    # removes it
//
// It also corrects XP that was cut off at a comma, 2,000 being stored as 2, on the recipes it reads.
// `repair-missing-ingredients` does that for the ones in the wiki's list of recipes. A flat-packed table and
// the total of what several steps take are only on a page.
//
// It reads the wiki page of every item that has several recipes, shares its name with another item, or isn't
// in the wiki's list of recipes. That takes ten minutes or more, and it writes only once it has read them all. Before writing, it saves the recipes
// it's about to change to scripts/creationSpecs-<db>-<time>.jsonl, which `restore-creation-specs` puts back.
// An item whose recipes changed since they were read is left alone, and anything that fails ends the run
// with exit code 1.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { computeTreeMinSkills } from '../src/lib/helpers/creation-tree-skills';
import { correctMisreadXp } from '../src/lib/helpers/misread-xp';
import { nameKey } from '../src/lib/helpers/wiki-ingredient-names';
import { isPartOfRecipe, recipeSignature, takesPartOfRecipe } from '../src/lib/helpers/wiki-recipe-output';
import { OsrsboxItemModel, type OsrsboxItemDocument } from '../src/lib/models/mongo-schemas/osrsbox-db-item-schema';
import type { GameItemCreationSpecs } from '../src/lib/models/osrsbox-db-item';
import { getCreationMethodsForItem } from './osrs-wiki-creation';
import { fetchWikiRecipes } from './osrs-wiki-bucket';
import {
    findOnWiki,
    prepareItemLookup,
    readNamesakeRecipes,
    readPageRecipes,
    type PageRecipes,
} from './populate-ingredients';
import { backUpRecipes, mongoUri, parseRepairArgs } from './repair-cli';

type StoredItem = Pick<OsrsboxItemDocument, 'id' | 'name' | 'wiki_name' | 'wiki_url' | 'wiki_version'> & {
    _id: mongoose.Types.ObjectId;
    creationSpecs?: GameItemCreationSpecs[];
};

const ITEM_FIELDS = { _id: 1, id: 1, name: 1, wiki_name: 1, wiki_url: 1, wiki_version: 1, creationSpecs: 1 };

/** An item's recipes, as they should be. */
export type ItemRepair = {
    item: StoredItem;
    /** The stored recipes, with any XP that was cut off corrected. */
    corrected: GameItemCreationSpecs[];
    after: GameItemCreationSpecs[];
};

export type RepairPlan = {
    /** Items with a recipe to remove, or with XP to correct. */
    repairs: ItemRepair[];
    /** Items that may have a recipe for something else, but which store none that's known to be right. */
    unclear: StoredItem[];
};

/**
 * Leaves out an item's stored recipes that make something else, and puts those that start from a half-made
 * version last.
 * @param stored - The item's recipes.
 * @param page - The recipes on its wiki page.
 * @returns The recipes to keep, or null when none of them is known to make the item. It then keeps what it
 * has, rather than ending up with no recipe at all.
 */
export function keepOwnRecipes(stored: GameItemCreationSpecs[], page: PageRecipes): GameItemCreationSpecs[] | null {
    const signaturesOf = (recipes: GameItemCreationSpecs[]) => new Set(recipes.map(recipeSignature));
    const own = signaturesOf([...page.fromScratch, ...page.fromHalfMade]);
    const fromHalfMade = signaturesOf(page.fromHalfMade);
    const others = signaturesOf(page.others);

    const isOwn = (spec: GameItemCreationSpecs) => own.has(recipeSignature(spec));
    if (!stored.some(isOwn)) return null;

    const kept = stored.filter((spec) => isOwn(spec) || !others.has(recipeSignature(spec)));
    const startsHalfMade = (spec: GameItemCreationSpecs) => fromHalfMade.has(recipeSignature(spec));
    return [...kept.filter((spec) => !startsHalfMade(spec)), ...kept.filter(startsHalfMade)];
}

/** Whether a recipe is one of these, perhaps with an ingredient left out. */
const isAmong = (recipes: GameItemCreationSpecs[]) => (spec: GameItemCreationSpecs) =>
    recipes.some((recipe) => isPartOfRecipe(spec, recipe));

/**
 * Leaves out an item's stored recipes that make another item of the same name.
 *
 * One that lacks an ingredient can be part of a recipe for either, and then it's taken for the item's own.
 * @param stored - The item's recipes.
 * @param own - The recipes that make it, as an import would store them.
 * @param namesakes - The recipes that make the other items.
 * @returns The recipes to keep. When all of them make another item, that's the ones that make this one.
 */
export function leaveOutNamesakes(
    stored: GameItemCreationSpecs[],
    own: GameItemCreationSpecs[],
    namesakes: GameItemCreationSpecs[],
): GameItemCreationSpecs[] {
    const isOwn = isAmong(own);
    const isNamesakes = isAmong(namesakes);
    const kept = stored.filter((spec) => isOwn(spec) || !isNamesakes(spec));
    return kept.length ? kept : own;
}

/**
 * Corrects a stored recipe's XP by the same recipe on a wiki page.
 * @param page - The recipes on the page, for this item or another.
 */
export function withPageXp(stored: GameItemCreationSpecs, page: GameItemCreationSpecs[]): GameItemCreationSpecs {
    // It can be right as it is: some recipes do give 2 XP.
    if (page.some((recipe) => isPartOfRecipe(stored, recipe))) return stored;

    const xp = stored.experienceGranted ?? [];
    for (const recipe of page.filter((it) => takesPartOfRecipe(stored, it))) {
        const experienceGranted = correctMisreadXp(xp, recipe.experienceGranted ?? []);
        if (experienceGranted !== xp) return { ...stored, experienceGranted };
    }
    return stored;
}

/** How many of an item's recipes are removed, added or given other XP. */
function countChanges({ item, corrected, after }: ItemRepair) {
    const stored = item.creationSpecs ?? [];
    return {
        removed: corrected.filter((spec) => !after.includes(spec)).length,
        added: after.filter((spec) => !corrected.includes(spec)).length,
        withOtherXp: after.filter((spec) => corrected.includes(spec) && !stored.includes(spec)).length,
    };
}

/** Compares the items whose recipes could be wrong with their wiki pages. */
async function planRepairs(items: StoredItem[]): Promise<RepairPlan> {
    const pages = new Map<string, ReturnType<typeof getCreationMethodsForItem>>();
    // The doses of a potion share a page, so each is read once.
    const fetchMethods = (title: string) => {
        const methods = pages.get(title) ?? getCreationMethodsForItem(title);
        pages.set(title, methods);
        return methods;
    };

    const plan: RepairPlan = { repairs: [], unclear: [] };
    const listedPages = new Set((await fetchWikiRecipes()).map(({ page }) => nameKey(page)));
    await prepareItemLookup();
    for (const item of items) {
        const stored = item.creationSpecs ?? [];
        if (!stored.length) continue;

        const owner = OsrsboxItemModel.hydrate(item);
        const { page: pageTitle, hasNamesake } = await findOnWiki(owner);
        // A single recipe is right when it can't be a namesake's, and `repair-missing-ingredients` could
        // compare it with the wiki's list.
        if (stored.length <= 1 && !hasNamesake && listedPages.has(nameKey(pageTitle))) continue;

        const page = await readPageRecipes(owner, { fetchMethods });
        if (!page) continue;

        const own = [...page.fromScratch, ...page.fromHalfMade];
        // Its own page has no recipe and a namesake's does, so that's where all of these came from. An import
        // would store none either.
        if (page.makesOnlyOthers && page.others.length) {
            plan.repairs.push({ item, corrected: stored, after: own });
            continue;
        }

        const corrected = stored.map((spec) => withPageXp(spec, [...own, ...page.others]));
        const mayBeNamesakes = hasNamesake && !corrected.every(isAmong(own));
        const namesakes = mayBeNamesakes ? await readNamesakeRecipes(owner, { fetchMethods }) : [];
        const kept = leaveOutNamesakes(corrected, own, namesakes);
        const after = page.others.length ? keepOwnRecipes(kept, page) : kept;
        if (!after) plan.unclear.push(item);

        const repair = { item, corrected, after: after ?? corrected };
        if (Object.values(countChanges(repair)).some(Boolean)) plan.repairs.push(repair);
    }
    return plan;
}

/**
 * Adds the items whose skill levels change because of the repairs.
 *
 * The levels stored with a recipe cover everything it's made from, all the way down, so they're worked out
 * again. They're only changed where a removed recipe made a difference.
 */
export function withSkillLevels(items: StoredItem[], repairs: ItemRepair[]): ItemRepair[] {
    const before = new Map(items.map((item) => [String(item._id), item.creationSpecs ?? []]));
    for (const { item, corrected } of repairs) before.set(String(item._id), corrected);
    const after = new Map([...before, ...repairs.map((repair) => [String(repair.item._id), repair.after] as const)]);
    const levelsBefore = computeTreeMinSkills(before).levels;
    const levelsAfter = computeTreeMinSkills(after).levels;

    return items.flatMap((item) => {
        const key = String(item._id);
        const stored = item.creationSpecs ?? [];
        const corrected = before.get(key)!;
        const repaired = after.get(key)!.map((spec, index) => {
            const levels = levelsAfter.get(key)![index];
            // A recipe read from the wiki just now has no levels yet.
            const oldLevels = levelsBefore.get(key)![corrected.indexOf(spec)];
            return Bun.deepEquals(levels, oldLevels) ? spec : { ...spec, treeMinSkills: levels };
        });
        const unchanged = repaired.length === stored.length && repaired.every((spec, index) => spec === stored[index]);
        return unchanged ? [] : [{ item, corrected, after: repaired }];
    });
}

function report({ repairs, unclear }: RepairPlan, changes: ItemRepair[], say: (line: string) => void): void {
    const itemName = (item: StoredItem) => `${item.name} (item ${item.id})`;
    const list = (heading: string, lines: string[]) => {
        say(`${lines.length} ${heading}`);
        for (const line of lines) say(`  ${line}`);
    };

    list(
        'item(s) have a recipe that makes something else:',
        repairs.flatMap((repair) => {
            const { removed, added } = countChanges(repair);
            if (!removed && !added) return [];
            const line = `${itemName(repair.item)}: remove ${removed} of ${repair.corrected.length}`;
            return [added ? `${line}, and add ${added} from its own page` : line];
        }),
    );
    list(
        'item(s) have XP stored too low, and get what their page says:',
        repairs.filter((repair) => countChanges(repair).withOtherXp).map(({ item }) => itemName(item)),
    );
    if (unclear.length) {
        list(
            'item(s) may have one too, but were left alone, since none of their recipes is known to be right:',
            unclear.map(itemName),
        );
    }

    const repaired = new Set(repairs.map(({ item }) => item));
    const levelsOnly = changes.filter(({ item }) => !repaired.has(item));
    if (levelsOnly.length) {
        list(
            'other item(s) need different skill levels because of that:',
            levelsOnly.map(({ item }) => itemName(item)),
        );
    }
}

export type RepairOptions = { apply: boolean; backupDir: string; say?: (line: string) => void };

/**
 * Finds the stored recipes that make something other than their item or have their XP too low, lists them
 * and, with `apply`, removes or corrects them. Works on the database mongoose is connected to.
 * @returns The plan, and how many items were written.
 */
export async function repairHalfMadeRecipes({
    apply,
    backupDir,
    say = console.log,
}: RepairOptions): Promise<{ plan: RepairPlan; written: number }> {
    const db = mongoose.connection.db!;
    const collection = db.collection<StoredItem>('items');
    const items = await collection.find({}, { projection: ITEM_FIELDS }).sort({ id: 1 }).toArray();
    if (!items.length) throw new Error(`No items in ${db.databaseName}.`);

    const plan = await planRepairs(items);
    const changes = withSkillLevels(items, plan.repairs);
    report(plan, changes, say);

    if (!apply || !changes.length) {
        say(changes.length ? 'Nothing written. Pass --apply to make these changes.' : 'Nothing to change.');
        return { plan, written: 0 };
    }

    backUpRecipes(
        changes.map(({ item }) => item),
        { dbName: db.databaseName, backupDir, say },
    );

    const { matchedCount } = await collection.bulkWrite(
        changes.map(({ item, after }) => ({
            updateOne: {
                filter: { _id: item._id, creationSpecs: item.creationSpecs },
                update: { $set: { creationSpecs: after } },
            },
        })),
    );
    say(`Wrote ${matchedCount} of ${changes.length} item(s).`);
    if (matchedCount < changes.length) {
        throw new Error('Some recipes changed while this ran and were left alone. Run it again to repair them.');
    }
    return { plan, written: matchedCount };
}

async function main() {
    const { apply, dbName } = parseRepairArgs(process.argv.slice(2));
    console.log(`${apply ? 'Repairing' : 'Checking'} ${dbName}. Reading the wiki takes ten minutes or more...`);
    await mongoose.connect(mongoUri(dbName), { dbName });
    try {
        await repairHalfMadeRecipes({ apply, backupDir: path.dirname(fileURLToPath(import.meta.url)) });
    } finally {
        await mongoose.disconnect();
    }
}

if (import.meta.main) {
    main().catch((error) => {
        console.error(`Stopped: ${error instanceof Error ? error.message : error}`);
        process.exit(1);
    });
}
