import { fetchQuery } from '#lib/helpers/fetch-query.ts';
import type { ItemSummary } from '#lib/models/game-item.ts';

/** Looks up the name and picture of each item the site has, out of a list of ids. */
export async function fetchItemSummaries(ids: number[], signal?: AbortSignal): Promise<ItemSummary[]> {
    const params = new URLSearchParams([...ids.map((id) => ['id', String(id)]), ['summary', '1']]);
    const response = await fetchQuery('/api/game-items', params, signal);
    if (!response.ok) throw new Error(`Status ${response.status}`);
    return (await response.json()) as ItemSummary[];
}
