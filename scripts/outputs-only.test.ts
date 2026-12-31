/**
 * Integration coverage for `--outputs-only`: filling in how many items each stored recipe makes from the
 * wiki, and copying those amounts from one database to another.
 *
 * Runs against a real MongoDB, with the wiki's answers made up here. Set TEST_MONGO_URI to point at a
 * throwaway instance, as in game-item-creation-cost.test.ts. Skipped when no such instance is reachable.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import mongoose from 'mongoose';
import { copyOutputAmounts } from './copy-output-amounts';

const TEST_MONGO_URI = process.env.TEST_MONGO_URI ?? 'mongodb://127.0.0.1:27018';
const DEV_DB = 'aris-maye-test';
const PROD_DB = 'aris-maye-test-prod';

async function mongoReachable(): Promise<boolean> {
    try {
        await mongoose.connect(TEST_MONGO_URI, { dbName: DEV_DB, serverSelectionTimeoutMS: 1500 });
        return true;
    } catch {
        return false;
    }
}

const reachable = await mongoReachable();
if (!reachable) console.warn(`[outputs-only] Skipping: no MongoDB at ${TEST_MONGO_URI}`);

/** An item row of a wiki recipe table. */
const row = (name: string, quantity: number) =>
    `<tr><td><a href="/w/x" title="${name}"><img src="x.png" /></a></td><td><a href="/w/x">${name}</a></td><td>${quantity}</td><td>1</td></tr>`;

/** A recipe as the wiki lays one out: what goes in, a total, then what comes out. */
const recipeHtml = (skill: string, xp: number, inputs: [string, number][], output: [string, number]) =>
    `<div class="recipe-table">
        <table><caption>Requirements</caption><tbody>
            <tr><th>Skill</th><th>Level</th><th>XP</th></tr>
            <tr><td><span data-skill="${skill}">${skill}</span></td><td>1</td><td>${xp}</td></tr>
        </tbody></table>
        <table><caption>Materials</caption><tbody>
            <tr><th colspan="2">Item</th><th>Quantity</th><th>Cost</th></tr>
            ${inputs.map(([name, quantity]) => row(name, quantity)).join('')}
            <tr><th colspan="3">Total cost</th><td>1</td></tr>
            ${row(...output)}
        </tbody></table>
    </div>`;

const WIKI_PAGES: Record<string, string> = {
    'Bronze arrow': recipeHtml(
        'Fletching',
        19.5,
        [
            ['Headless arrow', 15],
            ['Bronze arrowtips', 15],
        ],
        ['Bronze arrow', 15],
    ),
    'Prayer potion': recipeHtml('Herblore', 87.5, [['Snape grass', 1]], ['Prayer potion(3)', 1]),
    'Bronze javelin': recipeHtml(
        'Fletching',
        1,
        [
            ['Bronze javelin tips', 15],
            ['Javelin shaft', 15],
        ],
        ['Bronze javelin', 15],
    ),
};

/** The one item the importer needs to know about: without any, it takes the wiki to be broken. */
const WIKI_ITEMS = [{ page_name: 'Bronze arrow', item_name: 'Bronze arrow', item_id: ['882'], default_version: true }];

/** Answers the importer's wiki requests, or fails them all when the wiki is down. */
function stubWiki(down: boolean): typeof fetch {
    return (async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.hostname !== 'oldschool.runescape.wiki') throw new Error(`Unexpected request to ${url.hostname}`);
        if (down) return new Response('', { status: 404 });
        if (url.searchParams.get('action') === 'bucket') {
            return Response.json({
                bucket: url.searchParams.get('query')?.includes('.offset(0)') ? WIKI_ITEMS : [],
            });
        }
        const text = WIKI_PAGES[url.searchParams.get('page') ?? ''];
        if (!text) return Response.json({ error: { code: 'missingtitle' } });
        const sections = [{ index: '1', line: 'Creation' }];
        return Response.json({ parse: url.searchParams.get('prop') === 'sections' ? { sections } : { text } });
    }) as typeof fetch;
}

const ids = {
    arrow: new mongoose.Types.ObjectId(),
    headless: new mongoose.Types.ObjectId(),
    arrowtips: new mongoose.Types.ObjectId(),
    potion3: new mongoose.Types.ObjectId(),
    potion4: new mongoose.Types.ObjectId(),
    snapeGrass: new mongoose.Types.ObjectId(),
    javelin: new mongoose.Types.ObjectId(),
    javelinTips: new mongoose.Types.ObjectId(),
    javelinShaft: new mongoose.Types.ObjectId(),
};

const spec = (skillName: string, experienceAmount: number, ingredients: [mongoose.Types.ObjectId, number][]) => ({
    requiredSkills: [{ skillName, skillLevel: 1 }],
    experienceGranted: [{ skillName, experienceAmount }],
    ingredients: ingredients.map(([item, amount]) => ({ item, amount, consumedDuringCreation: true })),
});

const material = (_id: mongoose.Types.ObjectId, id: number, name: string) => ({
    _id,
    id,
    name,
    wiki_name: name,
    creationSpecs: [],
});

/** The items as they are stored before a fill-in: recipes with no amounts, and a price an import mustn't touch. */
const storedItems = () => [
    {
        ...material(ids.arrow, 882, 'Bronze arrow'),
        highPrice: 9,
        creationSpecs: [
            spec('Fletching', 19.5, [
                [ids.headless, 15],
                [ids.arrowtips, 15],
            ]),
        ],
    },
    {
        ...material(ids.potion3, 139, 'Prayer potion(3)'),
        creationSpecs: [spec('Herblore', 87.5, [[ids.snapeGrass, 1]])],
    },
    {
        ...material(ids.potion4, 2434, 'Prayer potion(4)'),
        creationSpecs: [spec('Herblore', 87.5, [[ids.snapeGrass, 1]])],
    },
    // Stored without its tips, so it matches no recipe on the wiki exactly.
    {
        ...material(ids.javelin, 825, 'Bronze javelin'),
        creationSpecs: [spec('Fletching', 1, [[ids.javelinShaft, 15]])],
    },
    material(ids.headless, 53, 'Headless arrow'),
    material(ids.arrowtips, 39, 'Bronze arrowtips'),
    material(ids.snapeGrass, 231, 'Snape grass'),
    material(ids.javelinTips, 19570, 'Bronze javelin tips'),
    material(ids.javelinShaft, 19584, 'Javelin shaft'),
];

type StoredItem = ReturnType<typeof storedItems>[number] & {
    creationSpecs: (ReturnType<typeof spec> & { outputAmount?: number })[];
};

describe.skipIf(!reachable)('--outputs-only', () => {
    const realFetch = globalThis.fetch;
    let importCreationForAllItems: typeof import('./populate-ingredients').importCreationForAllItems;
    let dev: mongoose.mongo.Db;
    let prod: mongoose.mongo.Db;

    const itemsIn = (db: mongoose.mongo.Db) => db.collection<StoredItem>('items').find().sort({ id: 1 }).toArray();

    /** Each item's amounts, by name, leaving out the items with no recipe. */
    const amountsIn = async (db: mongoose.mongo.Db) =>
        Object.fromEntries(
            (await itemsIn(db))
                .filter((item) => item.creationSpecs.length)
                .map((item) => [item.name, item.creationSpecs.map((recipe) => recipe.outputAmount)]),
        );

    /** An item as it was stored before, to tell that nothing but the amounts changed. */
    const withoutAmounts = (items: StoredItem[]) =>
        items.map((item) => ({
            ...item,
            creationSpecs: item.creationSpecs.map((recipe) => ({ ...recipe, outputAmount: undefined })),
        }));

    beforeAll(async () => {
        // The importer reads this once, when it loads.
        process.env.WIKI_MIN_REQUEST_MS = '0';
        // A copy of its own, since the importer reads the wiki's items once and other tests make up others.
        ({ importCreationForAllItems } = (await import(
            `./populate-ingredients?${'outputs-only'}`
        )) as typeof import('./populate-ingredients'));
        dev = mongoose.connection.db!;
        prod = mongoose.connection.useDb(PROD_DB).db!;
    });

    beforeEach(async () => {
        globalThis.fetch = stubWiki(false);
        for (const db of [dev, prod]) {
            await db.collection('items').deleteMany({});
            await db.collection('items').insertMany(storedItems());
        }
    });

    afterEach(() => {
        globalThis.fetch = realFetch;
    });

    afterAll(async () => {
        delete process.env.WIKI_MIN_REQUEST_MS;
        await dev.collection('items').deleteMany({});
        await prod.dropDatabase();
        await mongoose.disconnect();
    });

    const EXPECTED = {
        'Bronze arrow': [15],
        'Prayer potion(3)': [1],
        'Prayer potion(4)': [0.75],
        'Bronze javelin': [15],
    };

    it('fills in how many items each recipe makes, and changes nothing else', async () => {
        const before = await itemsIn(dev);
        expect(await importCreationForAllItems({ outputsOnly: true })).toEqual({ processed: 4, failed: 0 });
        expect(await amountsIn(dev)).toEqual(EXPECTED);
        expect(withoutAmounts(await itemsIn(dev))).toEqual(before);
    });

    it('writes nothing on a dry run', async () => {
        const before = await itemsIn(dev);
        await importCreationForAllItems({ outputsOnly: true, dryRun: true });
        expect(await itemsIn(dev)).toEqual(before);
    });

    it('reads nothing again once every recipe has an amount', async () => {
        await importCreationForAllItems({ outputsOnly: true });
        const after = await itemsIn(dev);
        expect(await importCreationForAllItems({ outputsOnly: true })).toEqual({ processed: 0, failed: 0 });
        expect(await itemsIn(dev)).toEqual(after);
    });

    it('counts the items it could not read, and gets them on the next run', async () => {
        const before = await itemsIn(dev);
        globalThis.fetch = stubWiki(true);
        expect(await importCreationForAllItems({ outputsOnly: true })).toEqual({ processed: 4, failed: 4 });
        expect(await itemsIn(dev)).toEqual(before);

        globalThis.fetch = stubWiki(false);
        await importCreationForAllItems({ outputsOnly: true });
        expect(await amountsIn(dev)).toEqual(EXPECTED);
    });

    describe('copying the amounts to prod', () => {
        beforeEach(async () => {
            await importCreationForAllItems({ outputsOnly: true });
            await prod.collection('items').updateOne({ _id: ids.arrow }, { $set: { highPrice: 12 } });
        });

        it('copies the amounts, and leaves the rest of prod as it was', async () => {
            const before = await itemsIn(prod);
            expect(await copyOutputAmounts(dev, prod, false)).toEqual({ changed: 4, unchanged: 0, unknown: [] });
            expect(await amountsIn(prod)).toEqual(EXPECTED);
            expect(withoutAmounts(await itemsIn(prod))).toEqual(before);
            expect(await copyOutputAmounts(dev, prod, false)).toEqual({ changed: 0, unchanged: 4, unknown: [] });
        });

        it('only counts on a dry run', async () => {
            const before = await itemsIn(prod);
            expect((await copyOutputAmounts(dev, prod, true)).changed).toBe(4);
            expect(await itemsIn(prod)).toEqual(before);
        });

        it('names the items dev has no amount for', async () => {
            await dev.collection('items').deleteOne({ _id: ids.javelin });
            const { changed, unknown } = await copyOutputAmounts(dev, prod, false);
            expect({ changed, unknown }).toEqual({ changed: 3, unknown: ['Bronze javelin'] });
        });
    });
});
