import { loadGuide } from '#lib/services/guide-service.server.ts';

export async function load({ setHeaders }) {
    return { report: await loadGuide('market', setHeaders) };
}
