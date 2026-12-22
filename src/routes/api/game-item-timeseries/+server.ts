import { json } from '@sveltejs/kit';
import { timeseries } from '#lib/services/grand-exchange-api-service.ts';
import { TimeSeriesOptionTimestep } from '#lib/models/grand-exchange-protocols.ts';
import type { RequestHandler } from '@sveltejs/kit';

const TIMESTEPS = Object.values(TimeSeriesOptionTimestep) as string[];

/**
 * An item's price history, passed through from the OSRS Wiki's prices API. Both parameters go
 * into that API's URL, so each is checked against what it can be rather than passed on as typed,
 * and the answer is cached so this route can't be used to hammer the wiki's API.
 */
export const GET: RequestHandler = async ({ url, setHeaders }) => {
    const id = url.searchParams.get('id') ?? '';
    const timestep = url.searchParams.get('timestep') ?? TimeSeriesOptionTimestep.SIX_HOURS;

    if (!/^\d{1,7}$/.test(id)) {
        return json({ error: 'id must be an item id' }, { status: 400 });
    }
    if (!TIMESTEPS.includes(timestep)) {
        return json({ error: `timestep must be one of ${TIMESTEPS.join(', ')}` }, { status: 400 });
    }

    try {
        const data = await timeseries({ id, timestep: timestep as TimeSeriesOptionTimestep });
        setHeaders({
            'Cache-Control': 'public, max-age=60',
            'Netlify-CDN-Cache-Control': 'public, max-age=300, stale-while-revalidate=300',
        });
        return json(data);
    } catch (error) {
        console.error('Failed to fetch timeseries', error);
        return json({ error: 'Failed to fetch timeseries' }, { status: 500 });
    }
};
