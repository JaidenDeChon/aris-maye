/**
 * Integration coverage for importing a recipe whose ingredient the game renamed since our item data was made.
 *
 * Runs against a real MongoDB, with the wiki's answers made up here. Set TEST_MONGO_URI to point at a
 * throwaway instance, as in game-item-creation-cost.test.ts. Skipped when no such instance is reachable.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import mongoose from 'mongoose';

const TEST_MONGO_URI = process.env.TEST_MONGO_URI ?? 'mongodb://127.0.0.1:27018';
const TEST_DB = 'aris-maye-test-renames';

type Importer = typeof import('./populate-ingredients');

/** The importer reads the wiki's items once, so each made-up wiki needs a copy of it that hasn't yet. */
const freshImporter = (copy: string): Promise<Importer> => import(`./populate-ingredients?${copy}`);

const reachable = await mongoose.connect(TEST_MONGO_URI, { dbName: TEST_DB, serverSelectionTimeoutMS: 1500 }).then(
    () => true,
    () => false,
);
if (!reachable) console.warn(`[renamed-ingredients] Skipping: no MongoDB at ${TEST_MONGO_URI}`);

const row = (name: string) =>
    `<tr><td><a href="/w/x" title="${name}"><img src="x.png" /></a></td><td><a href="/w/x">${name}</a></td><td>1</td><td>1</td></tr>`;

/** A recipe page that calls both ingredients by their current names. Only the horn has an item number we know. */
const DUST_PAGE = `<div class="recipe-table"><table><caption>Materials</caption><tbody>
    <tr><th colspan="2">Item</th><th>Quantity</th><th>Cost</th></tr>
    ${row('Goat horn')}${row('Brand new herb')}
    <tr><th colspan="3">Total cost</th><td>1</td></tr>
    ${row('Goat horn dust')}
</tbody></table></div>`;

const WIKI_ITEMS = [
    { page_name: 'Goat horn', item_name: 'Goat horn', item_id: ['9735'], default_version: true },
    { page_name: 'Brand new herb', item_name: 'Brand new herb', item_id: ['99999'], default_version: true },
];

const stubWiki = (async (input: RequestInfo | URL) => {
    const params = new URL(String(input)).searchParams;
    if (params.get('action') === 'bucket') {
        return Response.json({ bucket: params.get('query')?.includes('.offset(0)') ? WIKI_ITEMS : [] });
    }
    const sections = [{ index: '1', line: 'Creation' }];
    return Response.json({ parse: params.get('prop') === 'sections' ? { sections } : { text: DUST_PAGE } });
}) as typeof fetch;

const dustId = new mongoose.Types.ObjectId();
const hornId = new mongoose.Types.ObjectId();

/** Every field the item model insists on, so the importer can save the item. */
const material = (_id: mongoose.Types.ObjectId, id: number, name: string) => ({
    _id,
    id,
    name,
    wiki_name: name,
    last_updated: '2024-10-01',
    ...Object.fromEntries(
        [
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
        ].map((flag) => [flag, false]),
    ),
    cost: 1,
    examine: 'x',
    icon: 'x',
    creationSpecs: [],
});

describe.skipIf(!reachable)('importing a recipe with a renamed ingredient', () => {
    const realFetch = globalThis.fetch;
    const items = () => mongoose.connection.db!.collection('items');
    let importCreationForItemTitle: Importer['importCreationForItemTitle'];

    beforeAll(async () => {
        ({ importCreationForItemTitle } = await freshImporter('renamed'));
    });

    beforeEach(async () => {
        globalThis.fetch = stubWiki;
        await items().deleteMany({});
        await items().insertMany([
            material(dustId, 9736, 'Goat horn dust'),
            material(hornId, 9735, 'Desert goat horn'),
        ]);
    });
    afterAll(async () => {
        globalThis.fetch = realFetch;
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });

    it('finds it by its item number', async () => {
        await importCreationForItemTitle('Goat horn dust');
        const dust = await items().findOne({ _id: dustId });
        expect(dust?.creationSpecs[0].ingredients).toEqual([{ consumedDuringCreation: true, amount: 1, item: hornId }]);
    });

    it("keeps the name of one our data doesn't have", async () => {
        await importCreationForItemTitle('Goat horn dust');
        const dust = await items().findOne({ _id: dustId });
        expect(dust?.creationSpecs[0].missingIngredients).toEqual([{ name: 'Brand new herb', amount: 1 }]);
    });

    it("keeps the stored recipe when the wiki's item numbers can't be read", async () => {
        const stored = [{ requiredSkills: [], experienceGranted: [], ingredients: [], treeMinSkills: { herblore: 3 } }];
        await items().updateOne({ _id: dustId }, { $set: { creationSpecs: stored } });
        globalThis.fetch = (async (input: RequestInfo | URL) =>
            new URL(String(input)).searchParams.get('action') === 'bucket'
                ? Response.json({ error: 'down' })
                : stubWiki(input)) as typeof fetch;

        const importer = await freshImporter('renamed-down');
        await expect(importer.importCreationForItemTitle('Goat horn dust')).rejects.toThrow('down');
        expect((await items().findOne({ _id: dustId }))?.creationSpecs).toEqual(stored);
    });
});
