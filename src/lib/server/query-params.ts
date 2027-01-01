/**
 * A request's parameters, from its address or, for a list too long to fit there, from its body.
 * A route that reads them this way answers GET and POST alike. `fetchQuery` is the other half.
 */
export async function readQueryParams({ request, url }: { request: Request; url: URL }): Promise<URLSearchParams> {
    return request.method === 'POST' ? new URLSearchParams(await request.text()) : url.searchParams;
}
