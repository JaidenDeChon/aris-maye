import { error, type RequestHandler } from '@sveltejs/kit';
import { MAX_PLANNER_SUPPLIES } from '#lib/constants/bank-planner.ts';
import { PRICE_CACHE_HEADERS } from '#lib/constants/cache-headers.ts';
import { getBankRecipes } from '#lib/services/bank-planner-service.server.ts';

/**
 * The recipes a bank can reach, for the bank to XP planner. Takes one `id` per supply and
 * `ironman=1`. Quantities and skill levels aren't sent: the plan is worked out in the browser. The answer is
 * cached, because each request looks through the database several times.
 */
export const GET: RequestHandler = async ({ url, setHeaders }) => {
    const ids = [...new Set(url.searchParams.getAll('id').map(Number))];
    if (!ids.length || !ids.every((id) => Number.isSafeInteger(id) && id >= 0)) {
        error(400, 'Each id must be an item id.');
    }
    if (ids.length > MAX_PLANNER_SUPPLIES) error(400, `Send at most ${MAX_PLANNER_SUPPLIES} ids.`);

    const recipes = await getBankRecipes(ids, url.searchParams.get('ironman') === '1');
    setHeaders(PRICE_CACHE_HEADERS);
    return Response.json(recipes);
};
