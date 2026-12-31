/**
 * Reads the OSRS Wiki's structured data: every recipe, and the game's item number behind every item name.
 *
 * The wiki keeps both as tables ("buckets") that can be read a few thousand rows at a time, so the whole
 * game takes a handful of requests, where scraping item pages takes hours.
 *
 * Item numbers are what survive a rename. The game renamed "Desert goat horn" to "Goat horn", but it is
 * still item 9735, both on the wiki and in our data.
 */
import { wikiApi } from './osrs-wiki-creation';

/** The most rows the wiki returns at once. */
const ROWS_PER_REQUEST = 5000;

type BucketResponse<Row> = { bucket?: Row[]; error?: unknown };

/** An item infobox. Only the default version of a page with several has `default_version`. */
export type WikiItemRow = {
    page_name: string;
    item_name?: string;
    item_id?: string[];
    default_version?: string;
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
    materials: WikiRecipeItem[];
    tools: string[];
};

/** Item numbers by lower-case item name. One name can cover several, its default version's first. */
export type WikiItemNumbers = ReadonlyMap<string, readonly number[]>;

/** The title of each item's page, by item number. */
export type WikiItemPages = ReadonlyMap<number, string>;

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

const nameKey = (name: string) => name.trim().toLowerCase();

/** The game's item numbers in a row. Interface-only items have ones like "interface8330", which aren't. */
const gameNumbers = ({ item_id = [] }: WikiItemRow) => item_id.filter((id) => /^\d+$/.test(id)).map(Number);

const isDefaultVersion = ({ default_version }: WikiItemRow) => default_version !== undefined;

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

    const defaultsFirst = [...rows.filter(isDefaultVersion), ...rows.filter((row) => !isDefaultVersion(row))];
    for (const row of defaultsFirst) {
        add(byItemName, row.item_name, gameNumbers(row));
        if (isDefaultVersion(row)) add(byPageName, row.page_name, gameNumbers(row));
    }

    return new Map([...byPageName, ...byItemName]);
}

/** Lists the page each item number is on, which is where a renamed item is found again. */
export function indexItemPages(rows: WikiItemRow[]): WikiItemPages {
    return new Map(rows.flatMap((row) => gameNumbers(row).map((number) => [number, row.page_name] as const)));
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
    skills?: { name?: string; level?: string }[];
    output?: { name?: string };
};

/** Reads one recipe table, or null when it doesn't say what it makes. */
export function parseRecipeRow(row: WikiRecipeRow): WikiRecipe | null {
    if (!row.production_json) return null;
    const table = JSON.parse(row.production_json) as ProductionJson;
    const makes = table.output?.name?.trim();
    const materials = (table.materials ?? []).flatMap(({ name, quantity }) =>
        // As in the page scraper, a quantity that isn't a plain number counts as one.
        name?.trim() ? [{ name: name.trim(), quantity: Number(String(quantity).replaceAll(',', '')) || 1 }] : [],
    );
    if (!makes) return null;

    return {
        page: row.page_name,
        makes,
        levels: (table.skills ?? []).flatMap(({ name, level }) =>
            name && Number.isFinite(Number(level)) ? [{ skillName: name, skillLevel: Number(level) }] : [],
        ),
        materials,
        tools: (row.uses_tool ?? []).map((tool) => tool.trim()).filter(Boolean),
    };
}

/** Reads every item infobox on the wiki. */
export function fetchWikiItems(): Promise<WikiItemRow[]> {
    return fetchBucket<WikiItemRow>('infobox_item', ['page_name', 'item_name', 'item_id', 'default_version']);
}

/** Reads the item number behind every item name on the wiki. */
export async function fetchWikiItemNumbers(): Promise<WikiItemNumbers> {
    return indexItemNumbers(await fetchWikiItems());
}

/** Reads every recipe on the wiki. */
export async function fetchWikiRecipes(): Promise<WikiRecipe[]> {
    const rows = await fetchBucket<WikiRecipeRow>('recipe', ['page_name', 'uses_tool', 'production_json']);
    return rows.map(parseRecipeRow).filter((recipe) => recipe !== null);
}
