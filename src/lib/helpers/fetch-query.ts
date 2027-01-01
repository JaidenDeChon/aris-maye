/** Addresses up to about this long work everywhere. Servers turn away ones a few times longer. */
export const MAX_QUERY_LENGTH = 2_000;

/**
 * Asks one of our routes for something. Parameters go in the address, where the answer can be
 * cached, unless there are too many to fit. A whole bank is that long, and goes in the body instead.
 * The route has to read them with `readQueryParams`.
 */
export function fetchQuery(path: string, params: URLSearchParams, signal?: AbortSignal): Promise<Response> {
    const query = params.toString();
    return query.length > MAX_QUERY_LENGTH
        ? fetch(path, { method: 'POST', body: params, signal })
        : fetch(`${path}?${query}`, { signal });
}
