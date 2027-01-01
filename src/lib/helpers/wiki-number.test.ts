import { describe, expect, it } from 'bun:test';
import { firstWikiNumber, parseWikiNumber } from './wiki-number';

describe('parseWikiNumber', () => {
    it.each([
        ['2,000', 2000],
        [' 1,234,567.5 ', 1234567.5],
        [15, 15],
        ['0', 0],
        ['', undefined],
        [undefined, undefined],
        ['Varies', undefined],
        ['4×Construction level', undefined],
        ['1-3', undefined],
    ])('reads %p as %p', (text, expected) => {
        expect(parseWikiNumber(text)).toBe(expected);
    });
});

describe('firstWikiNumber', () => {
    it.each([
        ['3,445', 3445],
        ['90 (b)', 90],
        ['19.5', 19.5],
        ['Varies', undefined],
    ])('reads %p as %p', (text, expected) => {
        expect(firstWikiNumber(text)).toBe(expected);
    });
});
