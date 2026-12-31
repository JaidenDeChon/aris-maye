/**
 * Coverage for the repair that adds ingredients stored recipes lack.
 *
 * The first part only plans. The second writes to a real MongoDB, with the wiki's answers made up here. Set
 * TEST_MONGO_URI to point at a throwaway instance, as in game-item-creation-cost.test.ts. Skipped when no
 * such instance is reachable.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import type { GameItemCreationSpecs } from '../src/lib/models/osrsbox-db-item';
import type { WikiItemRow, WikiRecipe } from './osrs-wiki-bucket';
import { changesFor, planRepairs, repairMissingIngredients } from './repair-missing-ingredients';

const TEST_MONGO_URI = process.env.TEST_MONGO_URI ?? 'mongodb://127.0.0.1:27018';
const TEST_DB = 'aris-maye-test-repair';

const itemId = (id: number) => new mongoose.Types.ObjectId(id.toString(16).padStart(24, '0'));
const takes = (id: number, amount: number, consumedDuringCreation = true) => ({
    item: itemId(id),
    amount,
    consumedDuringCreation,
});
const recipe = (
    ingredients: ReturnType<typeof takes>[],
    skillLevel?: number,
    skillName = 'Fletching',
): GameItemCreationSpecs => ({
    requiredSkills: skillLevel ? [{ skillName, skillLevel }] : [],
    experienceGranted: [],
    ingredients,
    treeMinSkills: skillLevel ? { [skillName.toLowerCase()]: skillLevel } : null,
});
const item = (id: number, name: string, creationSpecs: GameItemCreationSpecs[] = []) => ({
    _id: itemId(id),
    id,
    name,
    wiki_name: name,
    wiki_url: `https://oldschool.runescape.wiki/w/${name.replaceAll(' ', '_')}`,
    creationSpecs,
});

const ids = {
    javelin: 19484,
    tips: 19582,
    shaft: 19584,
    hornDust: 9736,
    horn: 9735,
    pestle: 233,
    dart: 806,
    dartTip: 819,
    feather: 314,
    dose3: 139,
    dose4: 2434,
    herb: 99,
    grass: 231,
    medicine: 500,
};

/** The items as stored: the javelin and the dust each lack an ingredient, and the horn has its old name. */
const storedItems = () => [
    item(ids.javelin, 'Dragon javelin', [recipe([takes(ids.shaft, 15)], 92)]),
    item(ids.tips, 'Dragon javelin tips'),
    item(ids.shaft, 'Javelin shaft'),
    item(ids.hornDust, 'Goat horn dust', [recipe([takes(ids.pestle, 1, false)])]),
    item(ids.horn, 'Desert goat horn', [recipe([takes(ids.shaft, 1)], 40, 'Hunter')]),
    item(ids.pestle, 'Pestle and mortar'),
    item(ids.dart, 'Bronze dart', [
        recipe([takes(ids.dartTip, 10), takes(ids.feather, 10)], 10),
        recipe([takes(ids.dartTip, 10)], 10),
    ]),
    item(ids.dartTip, 'Bronze dart tip'),
    item(ids.feather, 'Feather'),
    { ...item(ids.dose3, 'Prayer potion(3)'), wiki_url: 'https://oldschool.runescape.wiki/w/Prayer_potion#3_dose' },
    {
        ...item(ids.dose4, 'Prayer potion(4)', [recipe([takes(ids.herb, 1)], 38, 'Herblore')]),
        wiki_url: 'https://oldschool.runescape.wiki/w/Prayer_potion#4_dose',
    },
    item(ids.herb, 'Ranarr potion (unf)'),
    item(ids.grass, 'Snape grass'),
    item(ids.medicine, 'Medicine', [recipe([takes(ids.hornDust, 1)], 5, 'Herblore')]),
];

const wikiItem = (id: number, name: string): WikiItemRow => ({
    page_name: name,
    item_name: name,
    item_id: [String(id)],
    default_version: true,
});
const WIKI_ITEMS = [
    wikiItem(ids.horn, 'Goat horn'),
    wikiItem(ids.hornDust, 'Goat horn dust'),
    wikiItem(ids.javelin, 'Dragon javelin'),
    wikiItem(31235, 'Gryphon feather'),
];

const wikiRecipe = (
    makes: string,
    materials: [string, number][],
    [skillName, skillLevel]: [string?, number?] = [],
    { page = makes, tools = [], xp = [] }: { page?: string; tools?: string[]; xp?: WikiRecipe['xp'] } = {},
): WikiRecipe => ({
    page,
    makes,
    levels: skillName && skillLevel ? [{ skillName, skillLevel }] : [],
    xp,
    materials: materials.map(([name, quantity]) => ({ name, quantity })),
    tools,
});
const WIKI_RECIPES = [
    wikiRecipe('Dragon javelin', [['Dragon javelin tips', 15], ['Javelin shaft', 15]], ['Fletching', 92]), // prettier-ignore
    wikiRecipe('Dragon javelin(p)', [['Dragon javelin', 5], ['Weapon poison', 1]], [], { page: 'Dragon javelin' }), // prettier-ignore
    wikiRecipe('Goat horn dust', [['Goat horn', 1]], [], { tools: ['Pestle and mortar'] }),
    wikiRecipe('Bronze dart', [['Bronze dart tip', 10], ['Feather', 10]], ['Fletching', 10]), // prettier-ignore
    wikiRecipe('Bronze dart', [['Bronze dart tip', 10], ['Gryphon feather', 10]], ['Fletching', 10]), // prettier-ignore
    wikiRecipe('Prayer potion(3)', [['Ranarr potion (unf)', 1], ['Snape grass', 1]], ['Herblore', 38], { page: 'Prayer potion' }), // prettier-ignore
];

const plan = () => planRepairs(storedItems(), WIKI_RECIPES, WIKI_ITEMS);

describe('planRepairs', () => {
    const missingFor = (name: string) =>
        plan().incomplete.flatMap((repair) =>
            repair.item.name === name ? repair.missing.map((it) => [it.name, it.amount, it.item?.id ?? null]) : [],
        );

    it('finds an ingredient whose new name we have', () => {
        expect(missingFor('Dragon javelin')).toEqual([['Dragon javelin tips', 15, ids.tips]]);
    });

    it('finds one we only have under its old name, by its item number', () => {
        expect(missingFor('Goat horn dust')).toEqual([['Goat horn', 1, ids.horn]]);
    });

    it("reports one we don't have", () => {
        expect(missingFor('Bronze dart')).toEqual([['Gryphon feather', 10, null]]);
    });

    it("checks a dose the wiki lists no recipe for against its page's", () => {
        expect(missingFor('Prayer potion(4)')).toEqual([['Snape grass', 1, ids.grass]]);
    });

    it("checks a recipe that isn't for the item it's stored on against the others on its page", () => {
        const items = storedItems();
        const poisoned = { ...items[0], _id: itemId(19486), id: 19486, name: 'Dragon javelin(p)', wiki_name: null };
        const { incomplete } = planRepairs([...items, poisoned], WIKI_RECIPES, WIKI_ITEMS);
        expect(incomplete.find(({ item }) => item.id === 19486)?.missing).toMatchObject([
            { name: 'Dragon javelin tips', amount: 15 },
        ]);
    });

    it('leaves an item alone when only its namesake takes more', () => {
        // The flat-packed cape rack takes just the planks. The built one, of the same name, takes a rack too.
        const planks = item(8782, 'Mahogany plank');
        const lesserRack = item(9845, 'Mahogany cape rack');
        const flatpack = {
            ...item(9846, 'Gilded cape rack', [recipe([takes(planks.id, 4)], 81, 'Construction')]),
            wiki_name: 'Gilded cape rack (flatpack)',
        };
        const built = wikiRecipe('Gilded cape rack', [['Mahogany cape rack', 1], ['Mahogany plank', 4]], ['Construction', 81]); // prettier-ignore
        const flatpackPage = { ...wikiItem(flatpack.id, 'Gilded cape rack'), page_name: 'Gilded cape rack (flatpack)' };

        const { incomplete, unmatched } = planRepairs([planks, lesserRack, flatpack], [built], [flatpackPage]);
        expect({ incomplete, unmatched }).toEqual({ incomplete: [], unmatched: 1 });
    });

    it('finds the page of an item renamed on the wiki by its number', () => {
        const bar = item(2349, 'Bronze bar');
        const sword = item(1277, 'Bronze sword', [recipe([], 4, 'Smithing')]);
        const shortsword = wikiRecipe('Bronze shortsword', [['Bronze bar', 1]], ['Smithing', 4]);

        const { incomplete } = planRepairs([bar, sword], [shortsword], [wikiItem(sword.id, 'Bronze shortsword')]);
        expect(incomplete).toMatchObject([{ item: { id: sword.id }, missing: [{ item: { id: bar.id } }] }]);
    });

    it("adds a wiki item's default version when its name covers several of ours", () => {
        const doses = [item(20913, 'Elder (-)(1)'), item(20916, 'Elder (-)(4)')];
        const overload = item(20988, 'Overload (-)(4)', [recipe([], 60, 'Herblore')]);
        const wikiItems = doses.map(({ id, name }) => ({
            ...wikiItem(id, name),
            page_name: 'Elder (-)',
            default_version: id === doses[1].id,
        }));

        const { incomplete } = planRepairs(
            [...doses, overload],
            [wikiRecipe('Overload (-)(4)', [['Elder (-)', 1]], ['Herblore', 60])],
            wikiItems,
        );
        expect(incomplete[0].missing).toMatchObject([{ name: 'Elder (-)', item: { id: doses[1].id } }]);
    });

    it('notes what a recipe lacks when it could be several and lacks something as each', () => {
        const gloves = item(1, 'Gloves (i)', [recipe([takes(ids.shaft, 1)])]);
        const options = ['Arena points#Rewards', 'Zeal tokens'].map((points) =>
            wikiRecipe('Gloves (i)', [
                ['Javelin shaft', 1],
                [points, 500],
            ]),
        );
        const { incomplete, unclear } = planRepairs([gloves, ...storedItems()], options, WIKI_ITEMS);
        expect(unclear).toEqual([]);
        const [{ after }] = changesFor([gloves], { incomplete, unclear, misreadXp: [], compared: 1, unmatched: 0 });
        expect(after.missingIngredients).toEqual([{ name: 'Arena points', amount: 500 }]);
    });

    it("doesn't take an ingredient for another item it's named after", () => {
        const bolts = item(877, 'Bronze bolts', [recipe([takes(9375, 10)], 9)]);
        const unfinished = item(9375, 'Bronze bolts (unf)');
        const wiki = wikiRecipe('Bronze bolts', [['Bronze bolts (unf)', 10], ['Gryphon feather', 10]], ['Fletching', 9]); // prettier-ignore
        const { incomplete } = planRepairs([bolts, unfinished], [wiki], WIKI_ITEMS);
        expect(incomplete).toMatchObject([{ missing: [{ name: 'Gryphon feather', item: null }] }]);
    });

    it('finds XP that was stored cut off at the comma, also on a recipe that lacks an ingredient', () => {
        const smithing = (experienceAmount: number) => [{ skillName: 'Smithing', experienceAmount }];
        const shield = item(1, 'Shield', [
            { ...recipe([takes(ids.shaft, 1)], 90, 'Smithing'), experienceGranted: smithing(2) },
        ]);
        const wiki = wikiRecipe('Shield', [['Javelin shaft', 1], ['Feather', 1]], ['Smithing', 90], { xp: smithing(2000) }); // prettier-ignore
        const items = [shield, ...storedItems()];
        const plan = planRepairs(items, [wiki], WIKI_ITEMS);
        expect(plan.misreadXp).toMatchObject([{ recipeIndex: 0, experienceGranted: smithing(2000) }]);

        const [{ after }] = changesFor(items, plan);
        expect(after.experienceGranted).toEqual(smithing(2000));
        expect(after.ingredients).toHaveLength(2);
    });

    it('counts the recipes it could not compare', () => {
        expect(plan()).toMatchObject({ compared: 7, unmatched: 2, unclear: [] });
    });
});

describe('changesFor', () => {
    const GRYPHON_FEATHERS = { name: 'Gryphon feather', amount: 10 };
    const dartWith = (missingIngredients: { name: string; amount: number }[], items = storedItems()) => {
        const dart = items.find(({ id }) => id === ids.dart)!;
        dart.creationSpecs[1] = { ...dart.creationSpecs[1], missingIngredients };
        return changesFor(items, planRepairs(items, WIKI_RECIPES, WIKI_ITEMS)).filter((it) => it.item.id === ids.dart);
    };

    it("keeps the name of an ingredient our data doesn't have, and changes nothing once it's kept", () => {
        expect(dartWith([])).toMatchObject([
            { recipeIndex: 1, after: { missingIngredients: [GRYPHON_FEATHERS], ingredients: [{ amount: 10 }] } },
        ]);
        expect(dartWith([GRYPHON_FEATHERS])).toEqual([]);
    });

    it('swaps the name for the item once our data has it', () => {
        const feather = item(31235, 'Gryphon feather');
        const [{ after }] = dartWith([GRYPHON_FEATHERS], [...storedItems(), feather]);
        expect(after.missingIngredients).toBeUndefined();
        expect(after.ingredients.map(({ item: id }) => String(id))).toEqual([ids.dartTip, feather.id].map((id) => String(itemId(id)))); // prettier-ignore
    });

    it('drops the name from a recipe that lacks nothing any more', () => {
        const items = storedItems();
        const dart = items.find(({ id }) => id === ids.dart)!;
        dart.creationSpecs[0] = { ...dart.creationSpecs[0], missingIngredients: [GRYPHON_FEATHERS] };
        const changes = changesFor(items, planRepairs(items, WIKI_RECIPES, WIKI_ITEMS));
        const first = changes.find((it) => it.item.id === ids.dart && it.recipeIndex === 0);
        expect(first?.after.missingIngredients).toBeUndefined();
    });

    it('works the levels out again, for the repaired recipe and any made from it', () => {
        const changes = changesFor(storedItems(), plan()).map(({ item, after }) => [item.name, after.treeMinSkills]);
        expect(changes).toEqual([
            ['Dragon javelin', { fletching: 92 }],
            ['Goat horn dust', { hunter: 40 }],
            ['Bronze dart', { fletching: 10 }],
            ['Prayer potion(4)', { herblore: 38 }],
            ['Medicine', { herblore: 5, hunter: 40 }],
        ]);
    });
});

const connection = mongoose.createConnection(TEST_MONGO_URI, {
    dbName: TEST_DB,
    serverSelectionTimeoutMS: 1500,
});
const reachable = await connection.asPromise().then(
    () => true,
    () => false,
);
if (!reachable) console.warn(`[repair-missing-ingredients] Skipping: no MongoDB at ${TEST_MONGO_URI}`);

describe.skipIf(!reachable)('repairMissingIngredients', () => {
    const realFetch = globalThis.fetch;
    const items = () => connection.db!.collection('items');
    const readAll = () => items().find().sort({ id: 1 }).toArray();
    let backupDir = '';

    const repair = (apply = true) =>
        repairMissingIngredients(connection.db!, { apply, backupDir, say: () => undefined });

    /** Answers the wiki's data requests with the rows above, in one page and then an empty one. */
    const stubWiki = (recipes = WIKI_RECIPES) => {
        const buckets: Record<string, unknown[]> = {
            infobox_item: WIKI_ITEMS,
            recipe: recipes.map(({ page, makes, levels, xp, materials, tools }) => ({
                page_name: page,
                uses_tool: tools.length ? tools : [''],
                production_json: JSON.stringify({
                    materials: materials.map(({ name, quantity }) => ({ name, quantity: String(quantity) })),
                    skills: levels.map(({ skillName, skillLevel }) => ({
                        name: skillName,
                        level: String(skillLevel),
                        experience: String(xp.find((it) => it.skillName === skillName)?.experienceAmount ?? ''),
                    })),
                    output: { name: makes, quantity: '1' },
                }),
            })),
        };
        globalThis.fetch = (async (input: RequestInfo | URL) => {
            const query = new URL(String(input)).searchParams.get('query') ?? '';
            const [, bucket] = query.match(/^bucket\('(\w+)'\)/) ?? [];
            return Response.json({ bucket: query.includes('.offset(0)') ? buckets[bucket] : [] });
        }) as typeof fetch;
    };

    beforeEach(async () => {
        backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'repair-missing-ingredients-'));
        await items().deleteMany({});
        await items().insertMany(storedItems());
        stubWiki();
    });
    afterEach(() => {
        globalThis.fetch = realFetch;
        fs.rmSync(backupDir, { recursive: true });
    });
    afterAll(async () => {
        await connection.dropDatabase();
        await connection.close();
    });

    it('writes nothing without apply', async () => {
        const before = await readAll();
        expect((await repair(false)).written).toBe(0);
        expect(await readAll()).toEqual(before);
        expect(fs.readdirSync(backupDir)).toEqual([]);
    });

    it('corrects XP that was stored too low, and changes nothing the second time', async () => {
        const [javelin] = WIKI_RECIPES;
        const FLETCHING_XP = 2000;
        const xp = (experienceAmount: number) => [{ skillName: 'Fletching', experienceAmount }];
        const stored = { ...recipe([takes(ids.tips, 15), takes(ids.shaft, 15)], 92), experienceGranted: xp(2) };
        await items().updateOne({ id: ids.javelin }, { $set: { creationSpecs: [stored] } });
        stubWiki([{ ...javelin, xp: xp(FLETCHING_XP) }]);

        expect((await repair()).written).toBe(1);
        expect((await items().findOne({ id: ids.javelin }))?.creationSpecs).toEqual([
            { ...stored, experienceGranted: xp(FLETCHING_XP) },
        ]);
        expect((await repair()).written).toBe(0);
    });

    it('adds what is missing and leaves every other field and item alone', async () => {
        // What the recipe makes is stored beside its ingredients once the gp fix is in, and has to survive.
        await items().updateOne({ id: ids.javelin }, { $set: { 'creationSpecs.0.outputAmount': 15, highPrice: 671 } });
        const before = await readAll();
        expect((await repair()).written).toBe(5);

        const after = await readAll();
        const changed = after.filter((doc, index) => !Bun.deepEquals(doc, before[index])).map(({ name }) => name);
        expect(changed.sort()).toEqual([
            'Bronze dart',
            'Dragon javelin',
            'Goat horn dust',
            'Medicine',
            'Prayer potion(4)',
        ]);

        const javelin = after.find(({ id }) => id === ids.javelin)!;
        expect(javelin).toEqual({
            ...before.find(({ id }) => id === ids.javelin)!,
            creationSpecs: [{ ...recipe([takes(ids.shaft, 15), takes(ids.tips, 15)], 92), outputAmount: 15 }],
        });
        const [complete, lacking] = after.find(({ id }) => id === ids.dart)!.creationSpecs;
        expect(complete).toEqual(recipe([takes(ids.dartTip, 10), takes(ids.feather, 10)], 10));
        expect(lacking).toEqual({
            ...recipe([takes(ids.dartTip, 10)], 10),
            missingIngredients: [{ name: 'Gryphon feather', amount: 10 }],
        });
    });

    it('removes the name it kept once our data has the item', async () => {
        await repair();
        await items().insertOne(item(31235, 'Gryphon feather'));
        await repair();
        const lacking = (await items().findOne({ id: ids.dart }))!.creationSpecs[1];
        expect(lacking).toEqual(recipe([takes(ids.dartTip, 10), takes(31235, 10)], 10));
    });

    it('has nothing left to do the second time', async () => {
        await repair();
        const repaired = await readAll();
        expect((await repair()).written).toBe(0);
        expect(await readAll()).toEqual(repaired);
        expect(fs.readdirSync(backupDir)).toHaveLength(1);
    });

    it('saves the changed items as they were, and no others', async () => {
        const before = (await readAll()).filter(({ creationSpecs }) => creationSpecs.length);
        await repair();
        const saved = fs
            .readFileSync(path.join(backupDir, fs.readdirSync(backupDir)[0]), 'utf8')
            .trim()
            .split('\n')
            .map((line) => mongoose.mongo.BSON.EJSON.parse(line));
        expect(saved.map(({ id }) => id).sort()).toEqual(
            [ids.medicine, ids.dose4, ids.hornDust, ids.javelin, ids.dart].sort(),
        );
        for (const { id, creationSpecs } of saved) {
            expect(creationSpecs).toEqual(before.find((doc) => doc.id === id)!.creationSpecs);
        }
    });

    it('touches nothing when the wiki is down', async () => {
        const before = await readAll();
        globalThis.fetch = (async () => new Response('', { status: 404 })) as unknown as typeof fetch;
        await expect(repair()).rejects.toThrow('404');
        expect(await readAll()).toEqual(before);
    });
});
