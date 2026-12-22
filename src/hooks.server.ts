import type { Handle } from '@sveltejs/kit/hooks';
import { env } from '$env/dynamic/private';
import { startMongo } from '$db/mongo.server';
import { noindexHeaderFor } from '#lib/seo/robots.ts';
import { withSecurityHeaders } from '#lib/server/security-headers.ts';

// Establish MongoDB connection. `$env/dynamic/private` is read at run time, so the credentials
// are never compiled into a bundle.
await startMongo(env).then(() => console.info('MongoDB connection established.'));

// Set up preloading etc.
export const handle: Handle = async ({ event, resolve }) => {
    const response = await resolve(event, {
        preload: ({ type, path }) => {
            // Preload ttf fonts. (osrs font)
            return type === 'font' || path.endsWith('.ttf');
        },
    });

    const secured = withSecurityHeaders(response);
    const noindex = noindexHeaderFor(event.url.host);
    if (noindex) secured.headers.set('X-Robots-Tag', noindex);
    return secured;
};
