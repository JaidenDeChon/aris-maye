import { error } from '@sveltejs/kit';
import { MAX_QUERY_BODY_BYTES } from '#lib/constants/supplies.ts';

/** Reads a body up to the limit. Its stated length is checked first, but a client can leave that out. */
async function readBody(request: Request): Promise<string> {
    const tooLong = () => error(413, 'Send fewer supplies.');
    if (Number(request.headers.get('content-length')) > MAX_QUERY_BODY_BYTES) tooLong();

    const decoder = new TextDecoder();
    let size = 0;
    let text = '';
    for await (const chunk of request.body ?? []) {
        size += chunk.byteLength;
        if (size > MAX_QUERY_BODY_BYTES) tooLong();
        text += decoder.decode(chunk, { stream: true });
    }
    return text + decoder.decode();
}

/**
 * A request's parameters, from its address or, for a list too long to fit there, from its body.
 * A route that reads them this way answers GET and POST alike. `fetchQuery` is the other half.
 */
export async function readQueryParams({ request, url }: { request: Request; url: URL }): Promise<URLSearchParams> {
    return request.method === 'POST' ? new URLSearchParams(await readBody(request)) : url.searchParams;
}
