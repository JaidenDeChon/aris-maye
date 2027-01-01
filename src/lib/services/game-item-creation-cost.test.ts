/**
 * Integration coverage for the creation-cost half of the profit/ROI pipeline.
 *
 * Runs against a real MongoDB so the aggregation is executed by the server rather
 * than asserted by inspection. Set TEST_MONGO_URI to point at a throwaway instance:
 *
 *   docker run -d --rm -p 27018:27017 mongo:7
 *   TEST_MONGO_URI=mongodb://127.0.0.1:27018 bun test
 *
 * Skipped automatically when no such instance is reachable.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import mongoose from 'mongoose';
import { gpPerXpExpr } from '#lib/helpers/recipe-output.ts';

const TEST_MONGO_URI = process.env.TEST_MONGO_URI ?? 'mongodb://127.0.0.1:27018';

/** Probes for a usable Mongo before declaring the suite. */
async function mongoReachable(): Promise<boolean> {
    try {
        await mongoose.connect(TEST_MONGO_URI, { dbName: 'aris-maye-test', serverSelectionTimeoutMS: 1500 });
        return true;
    } catch {
        return false;
    }
}

const reachable = await mongoReachable();
const describeIfMongo = reachable ? describe : describe.skip;

if (!reachable) {
    console.warn(`[creation-cost] Skipping: no MongoDB at ${TEST_MONGO_URI}`);
}

describeIfMongo('gpPerXpExpr', () => {
    const gpPerXp = async (creationProfit: number, outputAmount?: number) => {
        const experienceGranted = { skillName: 'Fletching', experienceAmount: 30 };
        const [row] = await mongoose.connection
            .db!.aggregate<{ gpPerXp: number }>([
                { $documents: [{ creationProfit, primarySpec: { outputAmount, experienceGranted } }] },
                { $set: { gpPerXp: gpPerXpExpr } },
            ])
            .toArray();
        return row.gpPerXp;
    };

    it('divides what an item loses by the XP that comes with it', async () => {
        expect(await gpPerXp(-90)).toBe(3);
        // 15 arrows share the 30 XP, so each comes with 2.
        expect(await gpPerXp(-90, 15)).toBe(45);
    });

    it('is free for an item that makes money or breaks even', async () => {
        expect(await gpPerXp(90)).toBe(0);
        expect(await gpPerXp(0)).toBe(0);
    });
});

describeIfMongo('creation cost for untradeable ingredients', () => {
    let OsrsboxItemModel: typeof import('#lib/models/mongo-schemas/osrsbox-db-item-schema.ts').OsrsboxItemModel;
    let getPaginatedGameItems: typeof import('./game-item-mongo-service.server').getPaginatedGameItems;

    // Minimal item shape satisfying the schema's required fields.
    const baseItem = {
        last_updated: '2026-01-01',
        incomplete: false,
        members: true,
        tradeable: true,
        stackable: false,
        stacked: null,
        noted: false,
        noteable: true,
        linked_id_item: null,
        linked_id_noted: null,
        linked_id_placeholder: null,
        placeholder: false,
        equipable: false,
        equipable_by_player: false,
        equipable_weapon: false,
        quest_item: false,
        duplicate: false,
        icon: 'x',
    };

    const seedlingObjectId = new mongoose.Types.ObjectId();
    const coinsObjectId = new mongoose.Types.ObjectId();
    const barObjectId = new mongoose.Types.ObjectId();

    const UNKNOWN_PROFIT = { creationCost: null, creationProfit: null, creationRoi: null };
    const profitOf = async (name: string) => {
        const { items } = await getPaginatedGameItems({ page: 1, perPage: 10, sortOrder: 'desc', profitMode: true });
        const item = items.find((it) => it.name === name) as Record<string, unknown> | undefined;
        expect(item).toBeDefined();
        return {
            creationCost: item!.creationCost ?? null,
            creationProfit: item!.creationProfit ?? null,
            creationRoi: item!.creationRoi ?? null,
        };
    };

    beforeAll(async () => {
        ({ OsrsboxItemModel } = await import('#lib/models/mongo-schemas/osrsbox-db-item-schema.ts'));
        ({ getPaginatedGameItems } = await import('./game-item-mongo-service.server'));

        await OsrsboxItemModel.deleteMany({});
        await OsrsboxItemModel.insertMany([
            {
                ...baseItem,
                _id: seedlingObjectId,
                id: 5364,
                name: 'Oak seedling (w)',
                // Untradeable: no market price, and `cost` is a meaningless base value.
                tradeable: false,
                tradeable_on_ge: false,
                cost: 1,
            },
            {
                ...baseItem,
                id: 5370,
                name: 'Oak sapling',
                tradeable_on_ge: true,
                cost: 1,
                highPrice: 316,
                creationSpecs: [
                    {
                        experienceGranted: [],
                        requiredSkills: [],
                        ingredients: [{ item: seedlingObjectId, amount: 1, consumedDuringCreation: true }],
                    },
                ],
            },
            {
                ...baseItem,
                _id: coinsObjectId,
                id: 995,
                name: 'Coins',
                // Coins carry the untradeable flag but their cost is a literal gp price.
                tradeable: false,
                tradeable_on_ge: false,
                stackable: true,
                cost: 1,
            },
            {
                ...baseItem,
                id: 113,
                name: 'Strength potion(4)',
                tradeable_on_ge: true,
                cost: 1,
                highPrice: 500,
                creationSpecs: [
                    {
                        experienceGranted: [],
                        requiredSkills: [],
                        ingredients: [{ item: coinsObjectId, amount: 5, consumedDuringCreation: true }],
                    },
                ],
            },
            {
                ...baseItem,
                _id: barObjectId,
                id: 2349,
                name: 'Bronze bar',
                tradeable_on_ge: true,
                cost: 8,
                highPrice: 150,
                buy_limit: 10_000,
            },
            {
                ...baseItem,
                id: 39,
                name: 'Bronze arrowtips',
                tradeable_on_ge: true,
                cost: 1,
                highPrice: 12,
                creationSpecs: [
                    {
                        experienceGranted: [],
                        requiredSkills: [],
                        ingredients: [{ item: barObjectId, amount: 1, consumedDuringCreation: true }],
                        outputAmount: 15,
                    },
                ],
            },
            {
                ...baseItem,
                id: 22446,
                name: 'Vial of blood',
                tradeable_on_ge: true,
                cost: 1,
                highPrice: 9000,
                creationSpecs: [
                    {
                        experienceGranted: [],
                        requiredSkills: [],
                        ingredients: [{ item: barObjectId, amount: 1, consumedDuringCreation: true }],
                        missingIngredients: [{ name: 'Blood sac', amount: 50 }],
                    },
                ],
            },
        ]);
    });

    afterAll(async () => {
        await OsrsboxItemModel.deleteMany({});
        await mongoose.disconnect();
    });

    it('does not invent a 1gp cost from an untradeable ingredient', async () => {
        const page = await getPaginatedGameItems({ page: 1, perPage: 10, sortOrder: 'desc', profitMode: true });
        const sapling = page.items.find((item) => item.name === 'Oak sapling') as Record<string, unknown> | undefined;

        expect(sapling).toBeDefined();
        // Previously this was 1, making profit 315 and ROI 31500%.
        expect(sapling!.creationCost ?? null).toBeNull();
        expect(sapling!.creationProfit ?? null).toBeNull();
    });

    it('still prices a coin fee, which is untradeable but is literally gp', async () => {
        const page = await getPaginatedGameItems({ page: 1, perPage: 10, sortOrder: 'desc', profitMode: true });
        const potion = page.items.find((item) => item.name === 'Strength potion(4)') as
            Record<string, unknown> | undefined;

        expect(potion).toBeDefined();
        expect(potion!.creationCost).toBe(5);
        // 500 less the 2% GE tax (10) and the 5gp fee.
        expect(potion!.creationProfit).toBe(485);
    });

    it('spreads the cost of a recipe that makes several over each of them', async () => {
        const page = await getPaginatedGameItems({ page: 1, perPage: 10, sortOrder: 'desc', profitMode: true });
        const arrowtips = page.items.find((item) => item.name === 'Bronze arrowtips') as
            Record<string, unknown> | undefined;

        // One 150gp bar makes 15. At 12gp each there's no GE tax.
        expect(arrowtips!.creationCost).toBe(10);
        expect(arrowtips!.creationProfit).toBe(2);
        expect(arrowtips!.creationRoi).toBeCloseTo(0.2);
        // A 10,000 bar buy limit is 150,000 arrowtips.
        expect(arrowtips!.craftsPerLimit).toBe(150_000);
    });

    it('keeps items with an unknown creation cost out of the ROI sort', async () => {
        const page = await getPaginatedGameItems({ page: 1, perPage: 10, sortOrder: 'roi-desc' });
        expect(page.items.some((item) => item.name === 'Oak sapling')).toBe(false);
    });

    it("doesn't know the cost when a tradeable ingredient has no GE price", async () => {
        await OsrsboxItemModel.updateOne({ _id: seedlingObjectId }, { $set: { tradeable_on_ge: true, cost: 40 } });
        const sapling = await profitOf('Oak sapling');
        await OsrsboxItemModel.updateOne({ _id: seedlingObjectId }, { $set: { tradeable_on_ge: false, cost: 1 } });

        expect(sapling).toEqual(UNKNOWN_PROFIT);
    });

    describe('for a recipe with an ingredient our item data lacks', () => {
        it('has no cost, profit or ROI', async () => {
            expect(await profitOf('Vial of blood')).toEqual(UNKNOWN_PROFIT);
        });

        it.each(['roi-desc', 'roi-value-desc'] as const)('is kept out of the %s sort', async (sortOrder) => {
            const page = await getPaginatedGameItems({ page: 1, perPage: 10, sortOrder });
            const names = page.items.map((item) => item.name);
            expect(names).toContain('Bronze arrowtips');
            expect(names).not.toContain('Vial of blood');
        });

        it.each(['roi-desc', 'desc'] as const)("isn't covered by the bank in the %s sort", async (sortOrder) => {
            const page = await getPaginatedGameItems({
                page: 1,
                perPage: 10,
                sortOrder,
                suppliesActive: true,
                supplies: { 2349: 1 },
            });
            expect(page.items.map((item) => item.name)).toEqual(['Bronze arrowtips']);
        });
    });
});
