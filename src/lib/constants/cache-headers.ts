/**
 * For public answers built from prices, which change about once an hour. The CDN answers repeat
 * requests for a few minutes, so asking again and again doesn't reach the database or the wiki.
 */
export const PRICE_CACHE_HEADERS = {
    'Cache-Control': 'public, max-age=60',
    'Netlify-CDN-Cache-Control': 'public, max-age=300, stale-while-revalidate=300',
} as const;
