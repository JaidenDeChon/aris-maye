import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { readQueryParams } from '#lib/server/query-params.ts';
import { fetchQuery, MAX_QUERY_LENGTH } from './fetch-query';

const ORIGIN = 'https://example.com';
/** Every item in a full bank. */
const BANK_IDS = Array.from({ length: 1_410 }, (_, index) => ['id', String(20_000 + index)]);

const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation((async () => new Response()) as never);
afterEach(() => fetchSpy.mockClear());

/** The request the last `fetchQuery` made, as a route would get it. */
function lastRequest() {
    const [path, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    const request = new Request(ORIGIN + path, init);
    return { request, url: new URL(request.url) };
}

describe('fetchQuery', () => {
    it.each([
        ['a few ids in the address', 'GET', BANK_IDS.slice(0, 3)],
        ['a whole bank in the body', 'POST', BANK_IDS],
    ])('sends %s, and the route reads the same ids', async (_, method, entries) => {
        const params = new URLSearchParams([...entries, ['supplies', '{"995":1}']]);
        await fetchQuery('/api/game-items', params);

        const event = lastRequest();
        expect(event.request.method).toBe(method);
        expect(event.url.href.length).toBeLessThan(MAX_QUERY_LENGTH);
        expect((await readQueryParams(event)).toString()).toBe(params.toString());
    });
});
