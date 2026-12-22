import { type RequestHandler } from '@sveltejs/kit';
import { getGuideStatus } from '#lib/services/guide-service.server.ts';
import { getHomepageStatus } from '#lib/services/homepage-service.server.ts';

/**
 * Where the homepage's data stands: when prices last updated, how much trade history is stored,
 * and how old each cached snapshot is, the guides' and calculators' included. Open it in a browser to check a deploy.
 */
export const GET: RequestHandler = async () => {
    const [homepage, guides] = await Promise.all([getHomepageStatus(), getGuideStatus()]);
    return Response.json({ ...homepage, guides });
};
