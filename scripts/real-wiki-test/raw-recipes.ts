// Every recipe exactly as the wiki stores it. Run directly, it counts the kinds of value in each field.
import { wikiApi } from '../osrs-wiki-creation';

type Row = { page_name: string; uses_tool?: string[]; production_json?: string };

export async function rawRecipes(): Promise<Row[]> {
    const rows: Row[] = [];
    for (;;) {
        const query = `bucket('recipe').select('page_name','uses_tool','production_json').limit(5000).offset(${rows.length}).run()`;
        const { bucket } = await wikiApi<{ bucket?: Row[] }>({ action: 'bucket', query });
        if (!bucket?.length) return rows;
        rows.push(...bucket);
    }
}

if (import.meta.main) {
    const kinds = new Map<string, { count: number; sample: string }>();
    const visit = (path: string, value: unknown, page: string) => {
        const kind = Array.isArray(value) ? 'list' : value === null ? 'null' : typeof value;
        const seen = kinds.get(`${path}:${kind}`);
        if (seen) seen.count += 1;
        else kinds.set(`${path}:${kind}`, { count: 1, sample: `${page}: ${JSON.stringify(value)}`.slice(0, 120) });
        if (value && typeof value === 'object') {
            for (const [key, child] of Object.entries(value)) visit(`${path}.${Array.isArray(value) ? '*' : key}`, child, page);
        }
    };
    const rows = await rawRecipes();
    for (const row of rows) if (row.production_json) visit('', JSON.parse(row.production_json), row.page_name);
    console.log(`@@ROWS ${rows.length}`);
    for (const [path, { count, sample }] of kinds) console.log(`@@K ${path} ${count} ${sample}`);
}
