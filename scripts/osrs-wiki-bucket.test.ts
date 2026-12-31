import { afterEach, describe, expect, it } from 'bun:test';
import {
    fetchWikiItemIndex,
    indexItemNumbers,
    indexItemPages,
    indexPagesByName,
    itemNumbersForName,
    parseRecipeRow,
    pickByNumber,
    splitLookupTitles,
    type WikiItemRow,
} from './osrs-wiki-bucket';

const realFetch = globalThis.fetch;
afterEach(() => {
    globalThis.fetch = realFetch;
});

/** Answers each request in turn, and records how far into the bucket it started. */
function answerWith(...responses: unknown[]): number[] {
    const offsets: number[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
        const query = new URL(String(input)).searchParams.get('query') ?? '';
        offsets.push(Number(query.match(/offset\((\d+)\)/)?.[1]));
        return Response.json(responses.shift());
    }) as typeof fetch;
    return offsets;
}

const ITEM_ROWS: WikiItemRow[] = [
    { page_name: 'Goat horn', item_name: 'Goat horn', item_id: ['9735'], default_version: true },
    { page_name: 'Prayer potion', item_name: 'Prayer potion(3)', item_id: ['139'], default_version: false },
    { page_name: 'Prayer potion', item_name: 'Prayer potion(4)', item_id: ['2434'], default_version: true },
    { page_name: 'Cooked crab', item_name: 'Cooked crab', item_id: ['7521'], default_version: false },
    { page_name: 'Cooked crab', item_name: 'Cooked crab', item_id: ['7523'], default_version: true },
    { page_name: 'Teak portal', item_name: 'Teak portal', item_id: ['interface8328'], default_version: true },
];

describe('indexItemNumbers', () => {
    const numbers = indexItemNumbers(ITEM_ROWS);

    it.each([
        ['an item, whatever its case', 'GOAT horn', [9735]],
        ['one version of an item', 'Prayer potion(3)', [139]],
        ["a page, as its default version's", 'Prayer potion', [2434]],
        ['a name several items share, the default version first', 'Cooked crab', [7523, 7521]],
        ['something with no item number', 'Teak portal', []],
        ['a name the wiki lacks', 'Desert goat horn', []],
    ])('finds the numbers of %s', (_, name, expected) => {
        expect(itemNumbersForName(numbers, name)).toEqual(expected);
    });
});

describe('indexItemPages', () => {
    it("lists the page of every version, and nothing that isn't an item in the game", () => {
        expect([...indexItemPages(ITEM_ROWS)]).toEqual([
            [9735, 'Goat horn'],
            [139, 'Prayer potion'],
            [2434, 'Prayer potion'],
            [7521, 'Cooked crab'],
            [7523, 'Cooked crab'],
        ]);
    });
});

describe('splitLookupTitles', () => {
    const rows: WikiItemRow[] = [
        ...ITEM_ROWS,
        { page_name: 'Dragon key', item_name: 'Dragon key', item_id: ['22087'], default_version: true },
        {
            page_name: 'Dragon key (unobtainable item)',
            item_name: 'Dragon key',
            item_id: ['22092'],
            default_version: true,
        },
        {
            page_name: 'Prayer potion (Last Man Standing)',
            item_name: 'Prayer potion(4)',
            item_id: ['20393'],
            default_version: true,
        },
        {
            page_name: 'Burnt giant crab meat',
            item_name: 'Burnt giant crab meat',
            item_id: ['7520'],
            default_version: true,
        },
        { page_name: 'Burnt crab meat', item_name: 'Burnt crab meat', item_id: ['31701'], default_version: true },
        { page_name: 'Oak lectern (flatpack)', item_name: 'Oak lectern', item_id: ['8534'], default_version: true },
        {
            page_name: 'Oak lectern (interface item)',
            item_name: 'Oak lectern',
            item_id: ['interface8334'],
            default_version: true,
        },
    ];
    const index = {
        numbers: indexItemNumbers(rows),
        pages: indexItemPages(rows),
        pagesByName: indexPagesByName(rows),
    };

    it.each([
        [
            'tells an item from another of the same name',
            22092,
            ['Dragon key (unobtainable item)', 'Dragon key'],
            { own: ['Dragon key (unobtainable item)'], namesakes: ['Dragon key'] },
        ],
        ['knows the item the plain name is about', 22087, ['Dragon key'], { own: ['Dragon key'], namesakes: [] }],
        [
            "takes a dose's name for the real potion's",
            20393,
            ['Prayer potion (Last Man Standing)', 'Prayer potion(4)', 'Prayer potion'],
            { own: ['Prayer potion (Last Man Standing)'], namesakes: ['Prayer potion(4)', 'Prayer potion'] },
        ],
        [
            'finds a renamed item by its number, when another item has its old name now',
            7520,
            ['Burnt crab meat'],
            { own: ['Burnt giant crab meat'], namesakes: ['Burnt crab meat'] },
        ],
        [
            'keeps a name whose page is about furniture, not an item',
            8534,
            ['Oak lectern (flatpack)', 'Oak lectern'],
            { own: ['Oak lectern (flatpack)', 'Oak lectern'], namesakes: [] },
        ],
        [
            "starts from our own title when the wiki doesn't list the number",
            99999,
            ['Oak stool', 'Dragon key'],
            { own: ['Oak stool'], namesakes: ['Dragon key'] },
        ],
        ['has nothing to split without a title', 99999, [], { own: [], namesakes: [] }],
    ])('%s', (_, number, titles, expected) => {
        expect(splitLookupTitles(number, titles, index)).toEqual(expected);
    });
});

describe('pickByNumber', () => {
    it('takes the first number we have, whatever order our items are in', () => {
        expect(pickByNumber([5, 3, 2], [{ id: 2 }, { id: 3 }])).toEqual({ id: 3 });
        expect(pickByNumber([5], [{ id: 2 }])).toBeNull();
    });
});

describe('parseRecipeRow', () => {
    it('reads a quantity whether the wiki stores it as text or as a number', () => {
        const table = {
            materials: [
                { name: 'Coins', quantity: '1,250' },
                { name: 'Feather', quantity: 15 },
            ],
            output: { name: 'Headless arrow' },
        };
        const row = { page_name: 'Headless arrow', production_json: JSON.stringify(table) };

        expect(parseRecipeRow(row)?.materials).toEqual([
            { name: 'Coins', quantity: 1250 },
            { name: 'Feather', quantity: 15 },
        ]);
    });

    it('reads what goes in, what comes out, the levels and the tools', () => {
        const table = {
            materials: [{ name: 'Goat horn', quantity: '1,000' }],
            skills: [{ name: 'Herblore', level: '3', experience: '1' }],
            output: { name: 'Goat horn dust', quantity: '1' },
        };
        expect(
            parseRecipeRow({
                page_name: 'Goat horn dust',
                uses_tool: ['Pestle and mortar'],
                production_json: JSON.stringify(table),
            }),
        ).toEqual({
            page: 'Goat horn dust',
            makes: 'Goat horn dust',
            levels: [{ skillName: 'Herblore', skillLevel: 3 }],
            xp: [{ skillName: 'Herblore', experienceAmount: 1 }],
            materials: [{ name: 'Goat horn', quantity: 1000 }],
            tools: ['Pestle and mortar'],
        });
    });

    it('leaves out XP that is described in words', () => {
        const skills = ['4×Construction level', 'Varies', '', '2,000'].map((experience) => ({
            name: 'Construction',
            level: '1',
            experience,
        }));
        const row = { page_name: 'Totem', production_json: JSON.stringify({ skills, output: { name: 'Totem' } }) };
        expect(parseRecipeRow(row)?.xp).toEqual([{ skillName: 'Construction', experienceAmount: 2000 }]);
    });

    it('takes an empty tool as none, and an unclear quantity as one', () => {
        const table = { materials: [{ name: 'Logs', quantity: '1-3' }], output: { name: 'Kindling' } };
        expect(
            parseRecipeRow({ page_name: 'Kindling', uses_tool: [''], production_json: JSON.stringify(table) }),
        ).toMatchObject({ materials: [{ name: 'Logs', quantity: 1 }], tools: [] });
    });

    it("skips a table that doesn't say what it makes", () => {
        expect(parseRecipeRow({ page_name: 'Broken arrow', production_json: '{"materials":[]}' })).toBeNull();
    });
});

describe('fetchWikiItemIndex', () => {
    const row = (name: string, id: string) => ({
        page_name: name,
        item_name: name,
        item_id: [id],
        default_version: false,
    });

    it('reads on until the wiki has no more, however few rows it sends at once', async () => {
        const offsets = answerWith(
            { bucket: [row('Logs', '1511'), row('Oak logs', '1521')] },
            { bucket: [row('Yew logs', '1515')] },
            { bucket: [] },
        );
        const { numbers } = await fetchWikiItemIndex();
        expect(offsets).toEqual([0, 2, 3]);
        expect(itemNumbersForName(numbers, 'Yew logs')).toEqual([1515]);
    });

    it('stops when the wiki reports an error in a normal response', async () => {
        answerWith({ error: 'Field item_id not found in bucket infobox_item' });
        await expect(fetchWikiItemIndex()).rejects.toThrow('Field item_id not found');
    });

    it('stops when the wiki sends nothing', async () => {
        answerWith({ bucket: [] });
        await expect(fetchWikiItemIndex()).rejects.toThrow('returned no infobox_item data');
    });
});
