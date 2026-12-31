// repair-half-made-recipes.ts
//
// Removes the stored recipes that make something other than their item, and changes nothing else.
//
// Some wiki pages explain an item one step at a time, with a recipe for each half-made version. The importer
// used to store those on the finished item as well. The site shows an item's first recipe, so a Sanfew serum
// was priced as if a super restore and unicorn horn dust were all it takes.
//
//   bun run repair-half-made-recipes -- --db=osrsbox-dev            # lists what it would remove
//   bun run repair-half-made-recipes -- --db=osrsbox-dev --apply    # removes it
//
// It reads the wiki page of every item with more than one recipe, which takes several minutes, and writes
// only once it has read them all. Before writing, it saves the recipes it's about to change to
// scripts/creationSpecs-<db>-<time>.jsonl, which `restore-creation-specs` puts back. An item whose recipes
// changed since they were read is left alone, and anything that fails ends the run with exit code 1.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { computeTreeMinSkills } from '../src/lib/helpers/creation-tree-skills';
import { recipeSignature } from '../src/lib/helpers/wiki-recipe-output';
import { OsrsboxItemModel, type OsrsboxItemDocument } from '../src/lib/models/mongo-schemas/osrsbox-db-item-schema';
import type { GameItemCreationSpecs } from '../src/lib/models/osrsbox-db-item';
import { getCreationMethodsForItem } from './osrs-wiki-creation';
import { prepareItemLookup, readPageRecipes, type PageRecipes } from './populate-ingredients';
import { backUpRecipes, mongoUri, parseRepairArgs } from './repair-cli';

type StoredItem = Pick<OsrsboxItemDocument, 'id' | 'name' | 'wiki_name' | 'wiki_url' | 'wiki_version'> & {
    _id: mongoose.Types.ObjectId;
    creationSpecs?: GameItemCreationSpecs[];
};

const ITEM_FIELDS = { _id: 1, id: 1, name: 1, wiki_name: 1, wiki_url: 1, wiki_version: 1, creationSpecs: 1 };

/** An item's recipes, as they should be. */
export type ItemRepair = { item: StoredItem; after: GameItemCreationSpecs[] };

export type RepairPlan = {
    /** Items with a recipe to remove. */
    repairs: ItemRepair[];
    /** Items whose page has recipes for something else, but which store none of the page's own recipes. */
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

/** Compares every item that has several recipes with its wiki page. */
async function planRepairs(items: StoredItem[]): Promise<RepairPlan> {
    const pages = new Map<string, ReturnType<typeof getCreationMethodsForItem>>();
    // The doses of a potion share a page, so each is read once.
    const fetchMethods = (title: string) => {
        const methods = pages.get(title) ?? getCreationMethodsForItem(title);
        pages.set(title, methods);
        return methods;
    };

    const plan: RepairPlan = { repairs: [], unclear: [] };
    await prepareItemLookup();
    for (const item of items) {
        const stored = item.creationSpecs ?? [];
        // With a single recipe there would be nothing left.
        if (stored.length <= 1) continue;

        const page = await readPageRecipes(OsrsboxItemModel.hydrate(item), { fetchMethods });
        if (!page?.others.length) continue;

        const after = keepOwnRecipes(stored, page);
        if (!after) plan.unclear.push(item);
        else if (after.length < stored.length) plan.repairs.push({ item, after });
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
    const after = new Map([...before, ...repairs.map((repair) => [String(repair.item._id), repair.after] as const)]);
    const levelsBefore = computeTreeMinSkills(before).levels;
    const levelsAfter = computeTreeMinSkills(after).levels;

    return items.flatMap((item) => {
        const key = String(item._id);
        const stored = before.get(key)!;
        const repaired = after.get(key)!.map((spec, index) => {
            const levels = levelsAfter.get(key)![index];
            const oldLevels = levelsBefore.get(key)![stored.indexOf(spec)];
            return Bun.deepEquals(levels, oldLevels) ? spec : { ...spec, treeMinSkills: levels };
        });
        const unchanged = repaired.length === stored.length && repaired.every((spec, index) => spec === stored[index]);
        return unchanged ? [] : [{ item, after: repaired }];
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
        repairs.map(({ item, after }) => {
            const stored = item.creationSpecs?.length ?? 0;
            return `${itemName(item)}: remove ${stored - after.length} of ${stored}`;
        }),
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
 * Finds the stored recipes that make something other than their item, lists them and, with `apply`, removes
 * them. Works on the database mongoose is connected to.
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
        say(changes.length ? 'Nothing written. Pass --apply to remove them.' : 'Nothing to change.');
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
    console.log(`${apply ? 'Repairing' : 'Checking'} ${dbName}. Reading the wiki takes several minutes...`);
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
