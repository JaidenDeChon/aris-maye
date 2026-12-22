import { type RequestHandler } from '@sveltejs/kit';
import { getMarketPulse } from '#lib/services/homepage-service.server.ts';

/** The homepage's Market pulse, read from the items rather than the cached snapshot. */
export const GET: RequestHandler = async () => Response.json(await getMarketPulse());
