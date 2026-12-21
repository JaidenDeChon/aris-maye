import { describe, expect, test } from 'bun:test';
import { SECURITY_HEADERS, applySecurityHeaders, withSecurityHeaders } from './security-headers';

describe('applySecurityHeaders', () => {
    test('adds every header to a response that has none', () => {
        const headers = new Headers({ 'Content-Type': 'text/html' });
        applySecurityHeaders(headers);
        for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(headers.get(name)).toBe(value);
    });

    test('keeps a header a route set itself', () => {
        const headers = new Headers({ 'Content-Security-Policy': "default-src 'none'; sandbox" });
        applySecurityHeaders(headers);
        expect(headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox");
        expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    });

    test('forbids framing the site', () => {
        expect(SECURITY_HEADERS['Content-Security-Policy']).toContain("frame-ancestors 'none'");
        expect(SECURITY_HEADERS['X-Frame-Options']).toBe('DENY');
    });
});

describe('withSecurityHeaders', () => {
    test('copies a response whose headers are read-only', () => {
        const redirect = Response.redirect('https://example.com/', 302);
        const result = withSecurityHeaders(redirect);
        expect(result.status).toBe(302);
        expect(result.headers.get('Location')).toBe('https://example.com/');
        expect(result.headers.get('X-Frame-Options')).toBe('DENY');
    });
});
