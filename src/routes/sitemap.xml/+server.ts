import type { RequestHandler } from '@sveltejs/kit';
import { renderSitemapResponse } from '#lib/seo/sitemap.ts';
import { getIndexableItemIds } from '#lib/services/game-item-mongo-service.server.ts';

export const GET: RequestHandler = () => renderSitemapResponse(getIndexableItemIds, null);
