/** The only host an item's stored wiki link may point at. */
export const WIKI_HOST = 'oldschool.runescape.wiki';

/**
 * The stored `wiki_url` if it is an https link to the OSRS Wiki, else null. Item documents are
 * data, so a link from one is never put in an `href` unchecked: a `javascript:` URL there would run
 * on this site when clicked. See docs/security/security-standard.md §5.
 */
export function safeWikiUrl(raw?: string | null): string | null {
    const value = raw?.trim();
    if (!value) return null;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && url.hostname === WIKI_HOST && !url.username && !url.password
            ? url.href
            : null;
    } catch {
        return null;
    }
}
