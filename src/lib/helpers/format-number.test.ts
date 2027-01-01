import { describe, expect, it } from 'bun:test';
import { formatAmount, formatGp, roundGp } from './format-number';

describe('roundGp', () => {
    it('keeps one decimal under 10 gp', () => {
        expect(roundGp(0.44)).toBe(0.4);
        expect(roundGp(-7.26)).toBe(-7.3);
    });

    it('rounds to whole gp from 10 up', () => {
        expect(roundGp(10.4)).toBe(10);
        expect(roundGp(-10.6)).toBe(-11);
        expect(roundGp(12_400.5)).toBe(12_401);
    });

    it('rounds up to 10 from just under it', () => {
        expect(roundGp(9.96)).toBe(10);
        expect(roundGp(-9.96)).toBe(-10);
    });

    it('never gives negative zero', () => {
        expect(Object.is(roundGp(-0.04), 0)).toBe(true);
    });
});

describe('formatGp', () => {
    it('adds commas and keeps the sign', () => {
        expect(formatGp(12_400)).toBe('12,400');
        expect(formatGp(-1662.4)).toBe('-1,662');
    });

    it('shows small amounts to one decimal', () => {
        expect(formatGp(0.4)).toBe('0.4');
        expect(formatGp(-0.04)).toBe('0');
        expect(formatGp(9.96)).toBe('10');
    });
});

describe('formatAmount', () => {
    it('shows two decimals at most', () => {
        expect(formatAmount(15)).toBe('15');
        expect(formatAmount(0.75)).toBe('0.75');
        expect(formatAmount(1.333)).toBe('1.33');
        expect(formatAmount(1370.5)).toBe('1,370.5');
    });
});
