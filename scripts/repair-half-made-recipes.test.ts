/**
 * Coverage for leaving out the recipes that make a half-made version of an item: in an import, and in the
 * repair of recipes already stored.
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
import { importCreationForItemTitle, type PageRecipes } from './populate-ingredients';
import { keepOwnRecipes, repairHalfMadeRecipes } from './repair-half-made-recipes';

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
};

const CRAFT_XP = 1;
const SERUM_LEVEL = 65;
const COCKTAIL_LEVEL = 5;

const spec = (ingredients: number[], skillLevel = SERUM_LEVEL): GameItemCreationSpecs => ({
    experienceGranted: [{ skillName: 'Herblore', experienceAmount: CRAFT_XP }],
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
        makesOnlyVariants: false,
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
const recipeHtml = (makes: string, inputs: string[]) =>
    `<div class="recipe-table">
        <table><caption>Requirements</caption><tbody>
            <tr><th>Skill</th><th>Level</th><th>XP</th></tr>
            <tr><td><span data-skill="Herblore">Herblore</span></td><td>${SERUM_LEVEL}</td><td>${CRAFT_XP}</td></tr>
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

/** Answers the importer's two wiki requests, or fails them all when the wiki is down. */
function stubWiki({ down = false } = {}): typeof fetch {
    return (async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.hostname !== 'oldschool.runescape.wiki') throw new Error(`Unexpected request to ${url.hostname}`);
        if (down) return new Response('', { status: 404 });
        if (url.searchParams.get('page') !== 'Sanfew serum') return Response.json({ error: { code: 'missingtitle' } });
        const sections = [{ index: '1', line: 'Creation' }];
        return Response.json({
            parse: url.searchParams.get('prop') === 'sections' ? { sections } : { text: SERUM_PAGE },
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

    it('touches nothing when a page cannot be read', async () => {
        const before = await itemsNow();
        globalThis.fetch = stubWiki({ down: true });
        await expect(repair(true)).rejects.toThrow('OSRS wiki API error: 404');
        expect(await itemsNow()).toEqual(before);
        expect(fs.readdirSync(backupDir)).toEqual([]);
    });
});
