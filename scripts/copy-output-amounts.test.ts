import { describe, expect, it } from 'bun:test';
import { outputAmountUpdate } from './copy-output-amounts';
import type { GameItemCreationSpecs } from '../src/lib/models/osrsbox-db-item';

const recipe = (ingredient: string, outputAmount?: number): GameItemCreationSpecs => ({
    experienceGranted: [],
    requiredSkills: [],
    ingredients: [{ item: ingredient as never, amount: 1, consumedDuringCreation: true }],
    ...(outputAmount === undefined ? {} : { outputAmount }),
});

describe('outputAmountUpdate', () => {
    it('sets the amount of each recipe that lacks it, whatever order the source has them in', () => {
        const source = [recipe('oak logs', 30), recipe('logs', 15)];
        expect(outputAmountUpdate([recipe('logs'), recipe('oak logs')], source)).toEqual({
            set: { 'creationSpecs.0.outputAmount': 15, 'creationSpecs.1.outputAmount': 30 },
            unknown: 0,
        });
    });

    it('sets nothing when the amounts already match', () => {
        expect(outputAmountUpdate([recipe('logs', 15)], [recipe('logs', 15)])).toEqual({ set: {}, unknown: 0 });
    });

    it('counts recipes the source has no amount for, and leaves them alone', () => {
        expect(outputAmountUpdate([recipe('logs', 15)], [])).toEqual({ set: {}, unknown: 1 });
        expect(outputAmountUpdate([recipe('logs')], [recipe('logs')])).toEqual({ set: {}, unknown: 1 });
    });
});
