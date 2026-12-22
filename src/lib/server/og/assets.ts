import resvgWasmUrl from '@resvg/resvg-wasm/index_bg.wasm?url';
import inter500Url from '@fontsource/inter/files/inter-latin-500-normal.woff?url';
import inter700Url from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import runescapeUrl from '../../../../static/fonts/runescape.ttf?url';
import type { ShareCardAssets } from './render-share-card';

// Imported with `?url`, so Vite ships each file with the client build under `/_app/immutable/`, and
// fetched from the site itself. Not `read()` from `$app/server`: adapter-netlify 7 writes the server
// to `.netlify/v1/` but its `read()` looks in `.netlify/server/`, so every share image fell back to
// the default one. Nor `event.fetch`, which serves these paths through that same `read()`.
let assets: Promise<ShareCardAssets> | null = null;

async function load(origin: string, path: string): Promise<ArrayBuffer> {
    const response = await fetch(new URL(path, origin));
    if (!response.ok) throw new Error(`Share card asset ${path} answered ${response.status}`);
    return response.arrayBuffer();
}

/**
 * The share card's fonts and resvg's WebAssembly, fetched once per warm function.
 * @param origin - The site's own origin (the request's `url.origin`).
 */
export function shareCardAssets(origin: string): Promise<ShareCardAssets> {
    assets ??= Promise.all([
        load(origin, runescapeUrl),
        load(origin, inter500Url),
        load(origin, inter700Url),
        load(origin, resvgWasmUrl),
    ])
        .then(([runescape, inter500, inter700, resvgWasm]) => ({
            fonts: [
                { name: 'RuneScape', data: runescape, weight: 400 as const },
                { name: 'Inter', data: inter500, weight: 500 as const },
                { name: 'Inter', data: inter700, weight: 700 as const },
            ],
            resvgWasm,
        }))
        .catch((error) => {
            assets = null;
            throw error;
        });
    return assets;
}
