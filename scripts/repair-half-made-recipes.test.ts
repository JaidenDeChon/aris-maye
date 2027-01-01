/**
 * Coverage for leaving out the recipes that make something else, a half-made version of an item or another
 * item of the same name: in an import, and in the repair of recipes already stored.
 *
 * Writes to a real MongoDB, with the wiki's answers made up here. Set TEST_MONGO_URI to point at a throwaway
 * instance, as in game-item-creation-cost.test.ts. Skipped when no such instance is reachable.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import type { GameItemCreationSpecs } from '../src/lib/models/osrsbox-db-item';
import type { PageRecipes } from './populate-ingredients';

// The wiki reader takes its waiting time between requests once, when it loads. There's no wiki to spare here.
process.env.WIKI_MIN_REQUEST_MS = '0';
const { importCreationForItemTitle } = await import('./populate-ingredients');
const { keepOwnRecipes, leaveOutNamesakes, repairHalfMadeRecipes, withPageXp } =
    await import('./repair-half-made-recipes');
delete process.env.WIKI_MIN_REQUEST_MS;

const TEST_MONGO_URI = process.env.TEST_MONGO_URI ?? 'mongodb://127.0.0.1:27018';
const TEST_DB = 'aris-maye-test-half-made';
const { EJSON } = mongoose.mongo.BSON;

const itemId = (id: number) => new mongoose.Types.ObjectId(id.toString(16).padStart(24, '0'));

const ids = {
    serum: 10925,
    step1: 10909,
    step2: 10917,
    restore: 3024,
    dust: 235,
    weed: 1526,
    nails: 10937,
    cocktail: 500,
    key: 22087,
    fakeKey: 22092,
    keyPiece: 22093,
    burntCrab: 7520,
    giantCrab: 7518,
    flatTable: 8560,
    plank: 8782,
};

const CRAFT_XP = 1;
const SERUM_LEVEL = 65;
const COCKTAIL_LEVEL = 5;
const KEY_LEVEL = 70;
const GIANT_CRAB_LEVEL = 21;
const RED_CRAB_LEVEL = 48;
const TABLE_LEVEL = 72;
const TABLE_XP = 3100;

const spec = (ingredients: number[], skillLevel = SERUM_LEVEL, experienceAmount = CRAFT_XP): GameItemCreationSpecs => ({
    experienceGranted: [{ skillName: 'Herblore', experienceAmount }],
    requiredSkills: [{ skillName: 'Herblore', skillLevel }],
    ingredients: ingredients.map((id) => ({ consumedDuringCreation: true, amount: 1, item: itemId(id) })),
    treeMinSkills: { herblore: SERUM_LEVEL },
});

const step1 = spec([ids.restore, ids.dust]);
const step2 = spec([ids.step1, ids.weed]);
const lastStep = spec([ids.step2, ids.nails]);
const total = spec([ids.restore, ids.dust, ids.weed, ids.nails]);

describe('keepOwnRecipes', () => {
    const page: PageRecipes = {
        pageTitle: 'Sanfew serum',
        fromScratch: [total],
        fromHalfMade: [lastStep],
        others: [step1, step2],
        makesOnlyOthers: false,
    };

    it('removes the recipes of half-made versions, and puts the one from scratch first', () => {
        expect(keepOwnRecipes([step1, step2, lastStep, total], page)).toEqual([total, lastStep]);
    });

    it('keeps a recipe the wiki does not have', () => {
        const unknown = spec([ids.cocktail]);
        expect(keepOwnRecipes([step1, unknown, total], page)).toEqual([unknown, total]);
    });

    it('never leaves an item with no recipe', () => {
        expect(keepOwnRecipes([step1, step2], page)).toBeNull();
    });
});

const key = spec([ids.keyPiece], KEY_LEVEL);
const giantCrab = spec([ids.giantCrab], GIANT_CRAB_LEVEL);
/** Raw red crab meat is newer than our data, so the recipe was stored without it. */
const redCrab = spec([], RED_CRAB_LEVEL);

describe('leaveOutNamesakes', () => {
    it("removes another item's recipe and keeps the item's own", () => {
        expect(leaveOutNamesakes([giantCrab, redCrab], [giantCrab], [redCrab])).toEqual([giantCrab]);
    });

    it("gives an item its own recipe when it only had another's", () => {
        expect(leaveOutNamesakes([redCrab], [giantCrab], [redCrab])).toEqual([giantCrab]);
    });

    it("keeps one that lacks an ingredient when it could be the item's own", () => {
        const unfinished = spec([], GIANT_CRAB_LEVEL);
        const namesake = spec([ids.keyPiece], GIANT_CRAB_LEVEL);
        expect(leaveOutNamesakes([unfinished], [giantCrab], [namesake])).toEqual([unfinished]);
    });

    it('keeps a recipe the wiki does not have', () => {
        expect(leaveOutNamesakes([key], [giantCrab], [redCrab])).toEqual([key]);
    });
});

/** What was stored of 3,100 XP. */
const CUT_OFF_XP = 3;
const table = spec([ids.plank], TABLE_LEVEL, TABLE_XP);
const cutOffTable = spec([ids.plank], TABLE_LEVEL, CUT_OFF_XP);

describe('withPageXp', () => {
    it('corrects XP that was cut off at the comma', () => {
        expect(withPageXp(cutOffTable, [giantCrab, table])).toEqual({
            ...cutOffTable,
            experienceGranted: table.experienceGranted,
        });
    });

    it('leaves alone a recipe the page has with that XP, or with other ingredients or levels', () => {
        expect(withPageXp(cutOffTable, [table, spec([ids.plank], TABLE_LEVEL, CUT_OFF_XP)])).toBe(cutOffTable);
        expect(withPageXp(cutOffTable, [spec([ids.nails], TABLE_LEVEL, TABLE_XP)])).toBe(cutOffTable);
        expect(withPageXp(cutOffTable, [spec([ids.plank], SERUM_LEVEL, TABLE_XP)])).toBe(cutOffTable);
    });
});

async function mongoReachable(): Promise<boolean> {
    try {
        await mongoose.connect(TEST_MONGO_URI, { dbName: TEST_DB, serverSelectionTimeoutMS: 1500 });
        return true;
    } catch {
        return false;
    } finally {
        await mongoose.disconnect();
    }
}

const reachable = await mongoReachable();
if (!reachable) console.warn(`[repair-half-made-recipes] Skipping: no MongoDB at ${TEST_MONGO_URI}`);

/** An item row of a wiki recipe table. */
const row = (name: string) =>
    `<tr><td><a href="/w/x" title="${name}"><img src="x.png" /></a></td><td><a href="/w/x">${name}</a></td><td>1</td><td>1</td></tr>`;

/** A recipe as the wiki lays one out: what goes in, a total, then what comes out. */
const recipeHtml = (makes: string, inputs: string[], level = SERUM_LEVEL, xp = String(CRAFT_XP)) =>
    `<div class="recipe-table">
        <table><caption>Requirements</caption><tbody>
            <tr><th>Skill</th><th>Level</th><th>XP</th></tr>
            <tr><td><span data-skill="Herblore">Herblore</span></td><td>${level}</td><td>${xp}</td></tr>
        </tbody></table>
        <table><caption>Materials</caption><tbody>
            <tr><th colspan="2">Item</th><th>Quantity</th><th>Cost</th></tr>
            ${inputs.map(row).join('')}
            <tr><th colspan="3">Total cost</th><td>1</td></tr>
            ${row(makes)}
        </tbody></table>
    </div>`;

const SERUM_PAGE = [
    recipeHtml('Mixture - step 1(4)', ['Super restore(4)', 'Unicorn horn dust']),
    recipeHtml('Mixture - step 2(4)', ['Mixture - step 1(4)', 'Snake weed']),
    recipeHtml('Sanfew serum(4)', ['Mixture - step 2(4)', 'Nail beast nails']),
    recipeHtml('Sanfew serum(4)', ['Super restore(4)', 'Unicorn horn dust', 'Snake weed', 'Nail beast nails']),
].join('');

const WIKI_PAGES: Record<string, string> = {
    'Sanfew serum': SERUM_PAGE,
    'Dragon key': recipeHtml('Dragon key', ['Dragon key piece'], KEY_LEVEL),
    'Burnt giant crab meat': recipeHtml('Burnt giant crab meat', ['Giant crab meat'], GIANT_CRAB_LEVEL),
    'Burnt crab meat': recipeHtml('Burnt crab meat', ['Raw red crab meat'], RED_CRAB_LEVEL),
    'Opulent table': recipeHtml('Opulent table', ['Mahogany plank'], TABLE_LEVEL, TABLE_XP.toLocaleString('en-US')),
};

const wikiItem = (page_name: string, item_name: string, id: number) => ({
    page_name,
    item_name,
    item_id: [String(id)],
    default_version: true,
});

/** Items that share a name on the wiki. The crab was renamed, and a newer one has its old name. */
const NEW_BURNT_CRAB = 31701;
const WIKI_ITEMS = [
    wikiItem('Sanfew serum', 'Sanfew serum(4)', ids.serum),
    wikiItem('Dragon key', 'Dragon key', ids.key),
    wikiItem('Dragon key (unobtainable item)', 'Dragon key', ids.fakeKey),
    wikiItem('Burnt giant crab meat', 'Burnt giant crab meat', ids.burntCrab),
    wikiItem('Burnt crab meat', 'Burnt crab meat', NEW_BURNT_CRAB),
    wikiItem('Opulent table (flatpack)', 'Opulent table', ids.flatTable),
];

/** The pages in the wiki's list of recipes. It has the table under the built one, which is no item. */
const LISTED_PAGES = [
    ...['Mixture - step 1(4)', 'Mixture - step 2(4)', 'Cocktail', 'Sanfew serum', 'Dragon key'],
    ...['Burnt giant crab meat', 'Burnt crab meat', 'Opulent table'],
];
const LISTED_RECIPES = LISTED_PAGES.map((page_name) => ({
    page_name,
    production_json: JSON.stringify({ output: { name: page_name } }),
}));

/** Answers the importer's wiki requests, or fails them all when the wiki is down. */
function stubWiki({ down = false } = {}): typeof fetch {
    return (async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.hostname !== 'oldschool.runescape.wiki') throw new Error(`Unexpected request to ${url.hostname}`);
        if (down) return new Response('', { status: 404 });
        if (url.searchParams.get('action') === 'bucket') {
            const query = url.searchParams.get('query') ?? '';
            const rows = query.startsWith("bucket('recipe')") ? LISTED_RECIPES : WIKI_ITEMS;
            return Response.json({ bucket: query.includes('.offset(0)') ? rows : [] });
        }
        const text = WIKI_PAGES[url.searchParams.get('page') ?? ''];
        if (!text) return Response.json({ error: { code: 'missingtitle' } });
        const sections = [{ index: '1', line: 'Creation' }];
        return Response.json({
            parse: url.searchParams.get('prop') === 'sections' ? { sections } : { text },
        });
    }) as typeof fetch;
}

/** Fields the item model insists on, so the importer can save the item. */
const REQUIRED_FLAGS = [
    'incomplete',
    'members',
    'tradeable',
    'tradeable_on_ge',
    'stackable',
    'noted',
    'noteable',
    'placeholder',
    'equipable',
    'equipable_by_player',
    'equipable_weapon',
    'quest_item',
    'duplicate',
];

const item = (id: number, name: string, creationSpecs: GameItemCreationSpecs[] = []) => ({
    _id: itemId(id),
    id,
    name,
    wiki_name: name,
    wiki_url: `https://oldschool.runescape.wiki/w/${name.replaceAll(' ', '_')}`,
    last_updated: '2024-10-01',
    ...Object.fromEntries(REQUIRED_FLAGS.map((flag) => [flag, false])),
    cost: 1,
    icon: 'x',
    creationSpecs,
});

const storedItems = () => [
    {
        ...item(ids.serum, 'Sanfew serum(4)', [step1, step2, lastStep, total]),
        wiki_name: 'Sanfew serum (4 dose)',
        wiki_url: 'https://oldschool.runescape.wiki/w/Sanfew_serum#4_dose',
        wiki_version: '4 dose',
    },
    item(ids.step1, 'Mixture - step 1(4)', [step1]),
    item(ids.step2, 'Mixture - step 2(4)', [step2]),
    item(ids.restore, 'Super restore(4)'),
    item(ids.dust, 'Unicorn horn dust'),
    item(ids.weed, 'Snake weed'),
    item(ids.nails, 'Nail beast nails'),
    item(ids.cocktail, 'Cocktail', [spec([ids.serum], COCKTAIL_LEVEL)]),
    // The importer reads the names of the ingredients once, so these are here for the tests further down.
    item(ids.keyPiece, 'Dragon key piece'),
    item(ids.giantCrab, 'Giant crab meat'),
    item(ids.plank, 'Mahogany plank'),
];

/** Items with the recipe of another one of the same name, next to that one. */
const storedNamesakes = () => [
    item(ids.key, 'Dragon key', [key]),
    {
        ...item(ids.fakeKey, 'Dragon key', [key]),
        wiki_name: 'Dragon key (unobtainable item)',
        wiki_url: 'https://oldschool.runescape.wiki/w/Dragon_key_(unobtainable_item)',
    },
    item(ids.burntCrab, 'Burnt crab meat', [giantCrab, redCrab]),
];

describe.skipIf(!reachable)('against a database', () => {
    const realFetch = globalThis.fetch;
    let backupDir: string;
    const lines: string[] = [];

    const collection = () => mongoose.connection.db!.collection<ReturnType<typeof storedItems>[number]>('items');
    const itemsNow = () => collection().find().sort({ id: 1 }).toArray();
    const recipesOf = async (id: number) => (await collection().findOne({ id }))?.creationSpecs ?? [];
    const ingredientsOf = (recipes: GameItemCreationSpecs[]) =>
        recipes.map(({ ingredients }) => ingredients.map((it) => String(it.item)));
    const repair = (apply: boolean) =>
        repairHalfMadeRecipes({ apply, backupDir, say: (line) => void lines.push(line) });

    beforeAll(async () => {
        await mongoose.connect(TEST_MONGO_URI, { dbName: TEST_DB, autoIndex: false });
    });

    beforeEach(async () => {
        lines.length = 0;
        backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'half-made-'));
        globalThis.fetch = stubWiki();
        await collection().deleteMany({});
        await collection().insertMany(storedItems());
    });

    afterEach(() => {
        globalThis.fetch = realFetch;
        fs.rmSync(backupDir, { recursive: true, force: true });
    });

    afterAll(async () => {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });

    it("imports a serum without its mixtures' recipes", async () => {
        await importCreationForItemTitle('Sanfew serum(4)');
        const stored = await recipesOf(ids.serum);
        expect(ingredientsOf(stored)).toEqual(ingredientsOf([total, lastStep]));
        expect(stored.map(({ outputAmount }) => outputAmount)).toEqual([1, 1]);
    });

    it('only lists what it would remove without --apply', async () => {
        const before = await itemsNow();
        expect((await repair(false)).written).toBe(0);
        expect(await itemsNow()).toEqual(before);
        expect(lines).toContain(`  Sanfew serum(4) (item ${ids.serum}): remove 2 of 4`);
        expect(fs.readdirSync(backupDir)).toEqual([]);
    });

    it('removes the recipes, changes no other item, and changes nothing the second time', async () => {
        const others = (await itemsNow()).filter(({ id }) => id !== ids.serum);
        expect((await repair(true)).written).toBe(1);
        expect(await recipesOf(ids.serum)).toEqual([total, lastStep]);
        expect((await itemsNow()).filter(({ id }) => id !== ids.serum)).toEqual(others);

        expect((await repair(true)).written).toBe(0);
    });

    it('saves the recipes as they were first', async () => {
        await repair(true);
        const [file] = fs.readdirSync(backupDir);
        const saved = fs.readFileSync(path.join(backupDir, file), 'utf8').trim().split('\n');
        expect(saved.map((line) => EJSON.parse(line))).toEqual([
            {
                _id: itemId(ids.serum),
                id: ids.serum,
                name: 'Sanfew serum(4)',
                creationSpecs: [step1, step2, lastStep, total],
            },
        ]);
    });

    describe('with items that share their name', () => {
        beforeEach(async () => {
            await collection().insertMany(storedNamesakes());
        });

        it("doesn't import another item's recipe, and clears one stored earlier", async () => {
            await importCreationForItemTitle(String(itemId(ids.fakeKey)));
            expect(await recipesOf(ids.fakeKey)).toEqual([]);

            await importCreationForItemTitle(String(itemId(ids.key)));
            expect(ingredientsOf(await recipesOf(ids.key))).toEqual(ingredientsOf([key]));
        });

        it('imports a renamed item from its own page', async () => {
            await importCreationForItemTitle(String(itemId(ids.burntCrab)));
            expect(ingredientsOf(await recipesOf(ids.burntCrab))).toEqual(ingredientsOf([giantCrab]));
        });

        it("removes the other items' recipes, and changes nothing the second time", async () => {
            expect((await repair(true)).written).toBe(3);
            expect(await recipesOf(ids.fakeKey)).toEqual([]);
            expect(await recipesOf(ids.burntCrab)).toEqual([giantCrab]);
            expect(await recipesOf(ids.key)).toEqual([key]);
            expect(lines).toContain(`  Dragon key (item ${ids.fakeKey}): remove 1 of 1`);

            expect((await repair(true)).written).toBe(0);
        });

        it("gives an item its own recipe when it only had another's", async () => {
            await collection().updateOne({ id: ids.burntCrab }, { $set: { creationSpecs: [redCrab] } });
            await repair(true);
            expect(ingredientsOf(await recipesOf(ids.burntCrab))).toEqual(ingredientsOf([giantCrab]));
            expect(lines).toContain(
                `  Burnt crab meat (item ${ids.burntCrab}): remove 1 of 1, and add 1 from its own page`,
            );
        });
    });

    it('corrects the XP of flat-packed furniture, by the page of what it builds', async () => {
        const levels = { construction: TABLE_LEVEL };
        await collection().insertOne({
            ...item(ids.flatTable, 'Opulent table', [{ ...cutOffTable, outputAmount: 1, treeMinSkills: levels }]),
            wiki_name: 'Opulent table (flatpack)',
            wiki_url: 'https://oldschool.runescape.wiki/w/Opulent_table_(flatpack)',
        });
        await repair(true);
        expect(await recipesOf(ids.flatTable)).toEqual([
            {
                ...cutOffTable,
                experienceGranted: table.experienceGranted,
                outputAmount: 1,
                treeMinSkills: levels,
            },
        ]);
        expect(lines).toContain(`  Opulent table (item ${ids.flatTable})`);
        expect((await repair(true)).written).toBe(0);
    });

    it('touches nothing when a page cannot be read', async () => {
        const before = await itemsNow();
        globalThis.fetch = stubWiki({ down: true });
        await expect(repair(true)).rejects.toThrow('OSRS wiki API error: 404');
        expect(await itemsNow()).toEqual(before);
        expect(fs.readdirSync(backupDir)).toEqual([]);
    });
});
