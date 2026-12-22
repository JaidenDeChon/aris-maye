import { loadGuide } from '#lib/services/guide-service.server.ts';

export async function load({ setHeaders }) {
    return { guide: await loadGuide('high-alch', setHeaders) };
}
