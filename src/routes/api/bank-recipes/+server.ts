import { error, type RequestHandler } from '@sveltejs/kit';
import { PRICE_CACHE_HEADERS } from '#lib/constants/cache-headers.ts';
import { MAX_SUPPLIES } from '#lib/constants/supplies.ts';
import { readQueryParams } from '#lib/server/query-params.ts';
import { getBankRecipes } from '#lib/services/bank-planner-service.server.ts';

/**
 * The recipes a bank can reach, for the bank to XP planner. Takes one `id` per supply and `ironman=1`.
 * Quantities and skill levels aren't sent: the plan is worked out in the browser.
 *
 * Each request looks through the database several times, so answers to GET are cached. Answers to POST
 * can't be, but those are for whole banks, and no two of them are alike.
 */
const listRecipes: RequestHandler = async (event) => {
    const params = await readQueryParams(event);
    const ids = [...new Set(params.getAll('id').map(Number))];
    if (!ids.length || !ids.every((id) => Number.isSafeInteger(id) && id >= 0)) {
        error(400, 'Each id must be an item id.');
    }
    if (ids.length > MAX_SUPPLIES) error(400, `Send at most ${MAX_SUPPLIES} ids.`);

    const recipes = await getBankRecipes(ids, params.get('ironman') === '1');
    if (event.request.method === 'GET') event.setHeaders(PRICE_CACHE_HEADERS);
    return Response.json(recipes);
};

export const GET = listRecipes;
/** For a bank too long for an address. It only reads, like GET. */
export const POST = listRecipes;
