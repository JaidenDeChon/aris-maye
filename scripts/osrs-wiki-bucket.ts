/**
 * Reads the OSRS Wiki's structured data: every recipe, and the game's item number behind every item name.
 *
 * The wiki keeps both as tables ("buckets") that can be read a few thousand rows at a time, so the whole
 * game takes a handful of requests, where scraping item pages takes hours.
 *
 * Item numbers are what survive a rename. The game renamed "Desert goat horn" to "Goat horn", but it is
 * still item 9735, both on the wiki and in our data.
 */
import { nameKey } from '../src/lib/helpers/wiki-ingredient-names';
import { parseWikiNumber } from '../src/lib/helpers/wiki-number';
import { wikiApi } from './osrs-wiki-creation';

/** The most rows the wiki returns at once. */
const ROWS_PER_REQUEST = 5000;

type BucketResponse<Row> = { bucket?: Row[]; error?: unknown };

/** An item infobox. A page with several versions has one for each, and marks the one it opens on. */
export type WikiItemRow = {
    page_name: string;
    item_name?: string;
    item_id?: string[];
    default_version: boolean;
};

/** A recipe table. `production_json` holds the table itself, `uses_tool` is `['']` when it needs none. */
export type WikiRecipeRow = {
    page_name: string;
    uses_tool?: string[];
    production_json?: string;
};

/** Something a recipe takes, or makes. */
export type WikiRecipeItem = { name: string; quantity: number };

export type WikiRecipe = {
    page: string;
    makes: string;
    levels: { skillName: string; skillLevel: number }[];
    /** The XP it gives, leaving out any the wiki describes in words, such as "4×Construction level". */
    xp: { skillName: string; experienceAmount: number }[];
    materials: WikiRecipeItem[];
    tools: string[];
};

/** Item numbers by lower-case item name. One name can cover several, its default version's first. */
export type WikiItemNumbers = ReadonlyMap<string, readonly number[]>;

/** The title of each item's page, by item number. */
export type WikiItemPages = ReadonlyMap<number, string>;

/** The pages an item can be found on, by a lower-case name: the page's own title, or that of an item on it. */
export type WikiPagesByName = ReadonlyMap<string, ReadonlySet<string>>;

/** What the wiki knows about the game's items, looked up by number and by name. */
export type WikiItemIndex = { numbers: WikiItemNumbers; pages: WikiItemPages; pagesByName: WikiPagesByName };

/**
 * Reads a whole bucket.
 *
 * Throws when the wiki reports an error, which it does with a normal 200 response, and when a bucket
 * comes back empty, since neither of the ones read here can be.
 */
async function fetchBucket<Row>(bucket: string, fields: (keyof Row & string)[]): Promise<Row[]> {
    const select = fields.map((field) => `'${field}'`).join(',');
    const rows: Row[] = [];

    // The wiki may return fewer rows than asked for, so only an empty page means the end.
    for (;;) {
        const response = await wikiApi<BucketResponse<Row>>({
            action: 'bucket',
            query: `bucket('${bucket}').select(${select}).limit(${ROWS_PER_REQUEST}).offset(${rows.length}).run()`,
        });
        if (!response.bucket) {
            throw new Error(`OSRS wiki couldn't read its ${bucket} data: ${JSON.stringify(response.error)}`);
        }
        if (!response.bucket.length) break;
        rows.push(...response.bucket);
    }

    if (!rows.length) throw new Error(`OSRS wiki returned no ${bucket} data.`);
    return rows;
}

/** The game's item numbers in a row. Interface-only items have ones like "interface8330", which aren't. */
const gameNumbers = ({ item_id = [] }: WikiItemRow) => item_id.filter((id) => /^\d+$/.test(id)).map(Number);

/**
 * Lists the item numbers behind each name.
 *
 * An item's own name comes before its page's: the page "Prayer potion" covers four items, and stands for
 * its default version only when no item is called exactly that.
 */
export function indexItemNumbers(rows: WikiItemRow[]): WikiItemNumbers {
    const byItemName = new Map<string, number[]>();
    const byPageName = new Map<string, number[]>();

    const add = (index: Map<string, number[]>, name: string | undefined, numbers: number[]) => {
        if (!name || !numbers.length) return;
        index.set(nameKey(name), [...(index.get(nameKey(name)) ?? []), ...numbers]);
    };

    const defaultsFirst = rows.toSorted((a, b) => Number(b.default_version) - Number(a.default_version));
    for (const row of defaultsFirst) {
        add(byItemName, row.item_name, gameNumbers(row));
        if (row.default_version) add(byPageName, row.page_name, gameNumbers(row));
    }

    return new Map([...byPageName, ...byItemName]);
}

/** Lists the page each item number is on, which is where a renamed item is found again. */
export function indexItemPages(rows: WikiItemRow[]): WikiItemPages {
    return new Map(rows.flatMap((row) => gameNumbers(row).map((number) => [number, row.page_name] as const)));
}

/** Lists the item pages behind each name. "Rope" is an item on five pages, one for each kind of rope. */
export function indexPagesByName(rows: WikiItemRow[]): WikiPagesByName {
    const pagesByName = new Map<string, Set<string>>();
    for (const row of rows) {
        if (!gameNumbers(row).length) continue;
        for (const name of [row.page_name, row.item_name]) {
            if (!name) continue;
            const pages = pagesByName.get(nameKey(name)) ?? new Set();
            pagesByName.set(nameKey(name), pages.add(row.page_name));
        }
    }
    return pagesByName;
}

/**
 * Tells the page titles that can be about an item from those about another item of the same name.
 *
 * The game has several items called "Dragon key", and only one of them is made from four key pieces. The
 * others have pages of their own, such as "Dragon key (unobtainable item)", which say nothing about making
 * one. Looking those up by name finds the recipe for the first.
 *
 * A title that no item goes by is kept. The page of a flat-packed "Oak lectern" has no recipe. It's made from
 * the same planks as the lectern built in a house, whose page is about furniture rather than an item.
 * @param itemNumber - The item's number.
 * @param titles - The titles it could be looked up by, likeliest first.
 * @param index - The wiki's items.
 * @returns The item's own titles, its page first, and the ones that are about another item.
 */
export function splitLookupTitles(
    itemNumber: number,
    titles: string[],
    { pages, pagesByName }: WikiItemIndex,
): { own: string[]; namesakes: string[] } {
    const ownPage = pages.get(itemNumber) ?? titles[0];
    if (!ownPage) return { own: [], namesakes: [] };

    const others = titles.filter((title) => nameKey(title) !== nameKey(ownPage));
    const isNamesake = (title: string) =>
        [...(pagesByName.get(nameKey(title)) ?? [])].some((page) => nameKey(page) !== nameKey(ownPage));
    return {
        own: [ownPage, ...others.filter((title) => !isNamesake(title))],
        namesakes: others.filter(isNamesake),
    };
}

/** The item numbers a wiki name stands for, none when the wiki has no such item. */
export function itemNumbersForName(numbers: WikiItemNumbers, name: string): readonly number[] {
    return numbers.get(nameKey(name)) ?? [];
}

/** The first of a name's item numbers that we have, so a name for several versions means its default. */
export function pickByNumber<Item extends { id: number }>(
    numbers: readonly number[],
    items: readonly Item[],
): Item | null {
    const number = numbers.find((wanted) => items.some(({ id }) => id === wanted));
    return items.find(({ id }) => id === number) ?? null;
}

/** The wiki stores a quantity as text on some recipes and as a number on others. */
type ProductionJson = {
    materials?: { name?: string; quantity?: string | number }[];
    skills?: { name?: string; level?: string; experience?: string }[];
    output?: { name?: string };
};

/** Reads one recipe table, or null when it doesn't say what it makes. */
export function parseRecipeRow(row: WikiRecipeRow): WikiRecipe | null {
    if (!row.production_json) return null;
    const table = JSON.parse(row.production_json) as ProductionJson;
    const makes = table.output?.name?.trim();
    const materials = (table.materials ?? []).flatMap(({ name, quantity }) =>
        // As in the page scraper, a quantity that isn't a plain number counts as one.
        name?.trim() ? [{ name: name.trim(), quantity: parseWikiNumber(quantity) || 1 }] : [],
    );
    if (!makes) return null;

    return {
        page: row.page_name,
        makes,
        levels: (table.skills ?? []).flatMap(({ name, level }) => {
            const skillLevel = parseWikiNumber(level);
            return name && skillLevel !== undefined ? [{ skillName: name, skillLevel }] : [];
        }),
        xp: (table.skills ?? []).flatMap(({ name, experience }) => {
            const experienceAmount = parseWikiNumber(experience);
            return name && experienceAmount !== undefined ? [{ skillName: name, experienceAmount }] : [];
        }),
        materials,
        tools: (row.uses_tool ?? []).map((tool) => tool.trim()).filter(Boolean),
    };
}

/** Reads every item infobox on the wiki. */
export function fetchWikiItems(): Promise<WikiItemRow[]> {
    return fetchBucket<WikiItemRow>('infobox_item', ['page_name', 'item_name', 'item_id', 'default_version']);
}

/** Reads every item on the wiki, ready to be looked up. */
export async function fetchWikiItemIndex(): Promise<WikiItemIndex> {
    const rows = await fetchWikiItems();
    return { numbers: indexItemNumbers(rows), pages: indexItemPages(rows), pagesByName: indexPagesByName(rows) };
}

/** Reads every recipe on the wiki. */
export async function fetchWikiRecipes(): Promise<WikiRecipe[]> {
    const rows = await fetchBucket<WikiRecipeRow>('recipe', ['page_name', 'uses_tool', 'production_json']);
    return rows.map(parseRecipeRow).filter((recipe) => recipe !== null);
}
