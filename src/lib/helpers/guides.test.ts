import { describe, expect, it } from 'bun:test';
import type { HomepageAlchPick, HomepageItem } from '#lib/models/homepage.ts';
import type { CheapestXpGuide, XpMethod } from '#lib/models/guides.ts';
import {
    alchPerLimit,
    cheapestPerSkill,
    compareCalculatorMethods,
    keepMixedDoses,
    levelBand,
    median,
    netCostPerXp,
    sortAlchPicks,
    summarizeChanges,
} from './guides';

function item(id: number, name: string, extra: Partial<HomepageItem> = {}): HomepageItem {
    return {
        id,
        name,
        icon: '',
        highPrice: null,
        lowPrice: null,
        buyLimit: null,
        creationCost: null,
        creationProfit: null,
        creationRoi: null,
        ironmanExitValue: null,
        craftsPerLimit: null,
        gpPerLimit: null,
        volume1h: null,
        volume24h: null,
        priceChange24h: null,
        typicalPrice24h: null,
        ...extra,
    };
}

function pick(id: number, name: string, profit: number, buyLimit: number | null): HomepageAlchPick {
    return { item: item(id, name, { buyLimit }), profit, buyPrice: 100, highalch: 100 + profit };
}

describe('levelBand', () => {
    it.each([
        [null, 1],
        [undefined, 1],
        [0, 1],
        [1, 1],
        [19, 1],
        [20, 20],
        [39, 20],
        [40, 40],
        [79, 60],
        [80, 80],
        [99, 80],
        [120, 80],
    ])('puts level %p in the band starting at %p', (level, min) => {
        expect(levelBand(level).min as number).toBe(min);
    });
});

describe('median', () => {
    it('takes the middle of an odd count', () => expect(median([3, 1, 2])).toBe(2));
    it('averages the middle two of an even count', () => expect(median([4, 1, 3, 2])).toBe(2.5));
    it('is null for nothing', () => expect(median([])).toBeNull());
});

describe('summarizeChanges', () => {
    it('counts rises and falls and finds the median', () => {
        expect(summarizeChanges([0.1, -0.05, 0, 0.2, -0.3])).toEqual({ rising: 2, falling: 2, medianChange: 0 });
    });
    it('handles an empty day', () => {
        expect(summarizeChanges([])).toEqual({ rising: 0, falling: 0, medianChange: null });
    });
});

describe('sortAlchPicks', () => {
    const picks = [pick(1, 'Big cast', 500, 10), pick(2, 'Big limit', 100, 1000), pick(3, 'No limit', 900, null)];

    it('ranks by profit per cast', () => {
        expect(sortAlchPicks(picks, 'cast').map((p) => p.item.id)).toEqual([3, 1, 2]);
    });

    it('ranks by profit per buy limit, with no limit last', () => {
        expect(sortAlchPicks(picks, 'limit').map((p) => p.item.id)).toEqual([2, 1, 3]);
    });

    it('breaks ties by name and leaves the input alone', () => {
        const tied = [pick(5, 'Zircon', 100, 10), pick(6, 'Amber', 100, 10)];
        expect(sortAlchPicks(tied, 'cast').map((p) => p.item.name)).toEqual(['Amber', 'Zircon']);
        expect(sortAlchPicks(tied, 'limit').map((p) => p.item.name)).toEqual(['Amber', 'Zircon']);
        expect(tied[0].item.name).toBe('Zircon');
    });
});

describe('alchPerLimit', () => {
    it('multiplies profit by the buy limit', () => expect(alchPerLimit(pick(1, 'A', 50, 70))).toBe(3500));
    it('is null without a buy limit', () => expect(alchPerLimit(pick(1, 'A', 50, null))).toBeNull());
});

describe('cheapestPerSkill', () => {
    const method = (id: number, gpPerXp: number, xp: number, level = 1): XpMethod => ({
        item: item(id, `Item ${id}`, { creationProfit: -gpPerXp * xp }),
        level,
        xp,
        actionXp: xp,
        gpPerXp,
    });

    it('counts every paying method as free and prefers more XP, however much one pays', () => {
        const pays = (id: number, profit: number, xp: number): XpMethod => ({
            item: item(id, `Item ${id}`, { creationProfit: profit }),
            level: 1,
            xp,
            actionXp: xp,
            gpPerXp: 0,
        });
        const guide: CheapestXpGuide = {
            computedAt: 0,
            skills: [
                {
                    skill: 'smithing',
                    bands: [{ min: 1, max: 19, rows: [pays(1, 1_500_000_000, 5), pays(2, 500, 59)] }],
                },
            ],
        };
        expect(cheapestPerSkill(guide)[0].method.item.id).toBe(2);
        expect(netCostPerXp(pays(2, 4500, 14))).toBeCloseTo(-321.43, 2);
    });

    it('takes the lowest GP per XP across bands, preferring more XP on a tie', () => {
        const guide: CheapestXpGuide = {
            computedAt: 0,
            skills: [
                {
                    skill: 'herblore',
                    bands: [
                        { min: 1, max: 19, rows: [method(1, 4, 10)] },
                        { min: 20, max: 39, rows: [method(2, 2, 25, 30), method(3, 2, 50, 38)] },
                    ],
                },
                { skill: 'magic', bands: [{ min: 1, max: 19, rows: [] }] },
            ],
        };
        const result = cheapestPerSkill(guide);
        expect(result).toHaveLength(1);
        expect(result[0].skill).toBe('herblore');
        expect(result[0].method.item.id).toBe(3);
    });
});

describe('compareCalculatorMethods', () => {
    it('ranks free methods by XP per action, so arrows made 15 at a time beat a bow worth less XP', () => {
        const free = (name: string, xp: number, actionXp: number) => ({
            id: 1,
            name,
            level: 1,
            xp,
            actionXp,
            netCost: -1,
            gpPerXp: 0,
        });
        const methods = [free('Shortbow', 10, 10), free('Rune arrow', 13.8, 207)];
        expect(methods.sort(compareCalculatorMethods)[0].name).toBe('Rune arrow');
    });
});

describe('keepMixedDoses', () => {
    const row = (name: string, xp: number, actionXp: number, xpSkill = 'herblore') => ({ name, xpSkill, xp, actionXp });

    it('lists a potion once, at the dose mixing it makes', () => {
        const rows = [
            row('Prayer potion(4)', 87.5 / 0.75, 87.5),
            row('Prayer potion(3)', 87.5, 87.5),
            row('Prayer potion(1)', 87.5 / 3, 87.5),
        ];
        expect(keepMixedDoses(rows).map(({ name }) => name)).toEqual(['Prayer potion(3)']);
    });

    it('keeps every dose when the mixed one is not listed', () => {
        const rows = [row('Attack mix(1)', 4, 8), row('Prayer potion(3)', 87.5, 87.5)];
        expect(keepMixedDoses(rows)).toEqual(rows);
    });

    it('leaves items made in batches, and charged jewellery, alone', () => {
        const rows = [
            row('Bronze arrow', 1.3, 19.5, 'fletching'),
            row('Games necklace(8)', 17.5, 17.5, 'magic'),
            row('Games necklace(1)', 17.5, 17.5, 'magic'),
        ];
        expect(keepMixedDoses(rows)).toEqual(rows);
    });
});
