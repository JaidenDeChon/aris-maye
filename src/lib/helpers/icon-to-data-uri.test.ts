import { describe, expect, it } from 'bun:test';
import { decodeIcon, iconToDataUri } from './icon-to-data-uri';

// The first bytes of a PNG and a GIF, base64-encoded.
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
const GIF = Buffer.from('GIF89a').toString('base64');

describe('decodeIcon', () => {
    it('decodes raw base64 by its magic number', () => {
        expect(decodeIcon(PNG)).toEqual({
            bytes: Uint8Array.from(Buffer.from(PNG, 'base64')),
            contentType: 'image/png',
        });
        expect(decodeIcon(GIF)?.contentType).toBe('image/gif');
    });

    it('keeps the type of a data URI', () => {
        expect(decodeIcon(`data:image/gif;base64,${GIF}`)?.contentType).toBe('image/gif');
    });

    it('is null for nothing', () => {
        expect(decodeIcon(null)).toBeNull();
        expect(decodeIcon('')).toBeNull();
    });
});

describe('icon types', () => {
    const html = Buffer.from('<script>alert(document.domain)</script>').toString('base64');

    it('refuses to serve a stored icon that is not a raster image', () => {
        expect(decodeIcon(`data:text/html;base64,${html}`)).toBeNull();
        expect(decodeIcon(`data:image/svg+xml;base64,${html}`)).toBeNull();
        expect(decodeIcon(`data:application/javascript;base64,${html}`)).toBeNull();
        expect(decodeIcon(`data:TEXT/HTML;base64,${html}`)).toBeNull();
    });

    it('gives no <img> source for one either', () => {
        expect(iconToDataUri(`data:image/svg+xml;base64,${html}`)).toBe('');
        expect(iconToDataUri(`data:text/html,<script>alert(1)</script>`)).toBe('');
    });

    it('still accepts the raster types', () => {
        expect(iconToDataUri(`data:image/png;base64,${PNG}`)).toBe(`data:image/png;base64,${PNG}`);
        expect(decodeIcon(`data:image/jpeg;base64,${PNG}`)?.contentType).toBe('image/jpeg');
        expect(decodeIcon(`data:image/webp;base64,${PNG}`)?.contentType).toBe('image/webp');
    });
});
