import { describe, expect, test } from 'bun:test';
import { safeWikiUrl } from './safe-wiki-url';

describe('safeWikiUrl', () => {
    test('keeps an OSRS Wiki link, anchor included', () => {
        expect(safeWikiUrl('https://oldschool.runescape.wiki/w/Oak_seedling#Watered')).toBe(
            'https://oldschool.runescape.wiki/w/Oak_seedling#Watered',
        );
    });

    test('drops links that could run script or leave the wiki', () => {
        expect(safeWikiUrl('javascript:alert(document.domain)')).toBeNull();
        expect(safeWikiUrl(' JavaScript:alert(1)')).toBeNull();
        expect(safeWikiUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
        expect(safeWikiUrl('http://oldschool.runescape.wiki/w/Coal')).toBeNull();
        expect(safeWikiUrl('https://oldschool.runescape.wiki.evil.example/w/Coal')).toBeNull();
        expect(safeWikiUrl('https://evil.example/@oldschool.runescape.wiki')).toBeNull();
        expect(safeWikiUrl('https://user@oldschool.runescape.wiki/w/Coal')).toBeNull();
        expect(safeWikiUrl('/w/Coal')).toBeNull();
    });

    test('is null for nothing', () => {
        expect(safeWikiUrl(undefined)).toBeNull();
        expect(safeWikiUrl('  ')).toBeNull();
    });
});
