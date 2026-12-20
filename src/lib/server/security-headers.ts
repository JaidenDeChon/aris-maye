/**
 * Headers every page and API response carries. See docs/security/security-standard.md §6.
 *
 * The CSP here only holds the directives that can't break a page: who may frame the site, where
 * forms may post, and what `<base>` and plugins may do. A full `script-src` policy is a separate,
 * tested change (the standard lists what it has to allow). `payment` stays allowed because the
 * Ko-fi tip panel is an iframe that may use it.
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
    'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), usb=(), interest-cohort=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Strict-Transport-Security': 'max-age=31536000',
};

/** Sets each header unless the route already set its own (the icon route sets a stricter CSP). */
export function applySecurityHeaders(headers: Headers): void {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        if (!headers.has(name)) headers.set(name, value);
    }
}

/**
 * The response with the headers added. A few responses (`Response.redirect`, a proxied `fetch`)
 * have read-only headers; those are copied into a new response rather than failing the request.
 */
export function withSecurityHeaders(response: Response): Response {
    try {
        applySecurityHeaders(response.headers);
        return response;
    } catch {
        const copy = new Response(response.body, response);
        applySecurityHeaders(copy.headers);
        return copy;
    }
}
