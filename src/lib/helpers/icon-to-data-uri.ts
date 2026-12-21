const PNG_MAGIC = 'iVBOR';
const GIF_MAGIC = 'R0lG';
const JPEG_MAGIC = '/9j/';
const WEBP_MAGIC = 'UklGR';

/**
 * The only image types an icon may be. Icons are stored in the database and the icon route serves
 * them from this site's own origin, so a stored `data:text/html` or `data:image/svg+xml` icon would
 * otherwise run as a page on this site (stored XSS). See docs/security/security-standard.md §5.
 */
export const ICON_CONTENT_TYPES = ['image/png', 'image/gif', 'image/jpeg', 'image/webp'] as const;

export function isAllowedIconType(type: string): boolean {
    return (ICON_CONTENT_TYPES as readonly string[]).includes(type.trim().toLowerCase());
}

/**
 * Normalizes an icon string (raw base64 or already data URI) into a data URI suitable for <img src>.
 * A data URI of any type other than a raster image comes back empty.
 */
export function iconToDataUri(icon?: string | null): string {
    if (!icon) return '';
    if (icon.startsWith('data:')) {
        const type = icon.slice('data:'.length).split(/[;,]/, 1)[0];
        return isAllowedIconType(type) ? icon : '';
    }

    if (icon.startsWith(PNG_MAGIC)) return `data:image/png;base64,${icon}`;
    if (icon.startsWith(GIF_MAGIC)) return `data:image/gif;base64,${icon}`;
    if (icon.startsWith(JPEG_MAGIC)) return `data:image/jpeg;base64,${icon}`;
    if (icon.startsWith(WEBP_MAGIC)) return `data:image/webp;base64,${icon}`;

    // Default to PNG if unrecognized.
    return `data:image/png;base64,${icon}`;
}

/**
 * An icon string (raw base64 or a data URI) as image bytes and their content type, for serving it
 * as a file. Null when there's nothing to decode, or when it isn't one of the allowed image types.
 */
export function decodeIcon(icon?: string | null): { bytes: Uint8Array; contentType: string } | null {
    const match = iconToDataUri(icon).match(/^data:([^;,]+);base64,(.+)$/);
    if (!match) return null;
    const contentType = match[1].toLowerCase();
    if (!isAllowedIconType(contentType)) return null;
    const bytes = Uint8Array.from(Buffer.from(match[2], 'base64'));
    return bytes.length ? { bytes, contentType } : null;
}

export default iconToDataUri;
