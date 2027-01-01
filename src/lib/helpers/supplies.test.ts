import { describe, expect, it } from 'bun:test';
import { addSupplies } from './supplies';

describe('addSupplies', () => {
    const saved = [
        { id: 1515, quantity: 100 },
        { id: 561, quantity: 7 },
    ];

    it('raises what is already there and puts new supplies after it', () => {
        const added = [
            { id: 995, quantity: 5 },
            { id: 1515, quantity: 20 },
        ];
        expect(addSupplies(saved, added)).toEqual([
            { id: 1515, quantity: 120 },
            { id: 561, quantity: 7 },
            { id: 995, quantity: 5 },
        ]);
    });

    it('leaves the saved list itself alone', () => {
        addSupplies(saved, [{ id: 561, quantity: 1 }]);
        expect(saved[1]).toEqual({ id: 561, quantity: 7 });
    });
});
