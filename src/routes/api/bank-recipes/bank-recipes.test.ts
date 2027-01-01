import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { PRICE_CACHE_HEADERS } from '#lib/constants/cache-headers.ts';
import { MAX_SUPPLIES } from '#lib/constants/supplies.ts';
import type { PlannerDoc, PlannerSpec } from '#lib/helpers/bank-recipes.ts';
import type { BankRecipes } from '#lib/models/bank-planner.ts';
import { OsrsboxItemModel } from '#lib/models/mongo-schemas/osrsbox-db-item-schema.ts';
import { GET } from './+server';

const uses = (...items: string[]): PlannerSpec => ({
    requiredSkills: [{ skillName: 'Fletching', skillLevel: 1 }],
    experienceGranted: [{ skillName: 'Fletching', experienceAmount: 5 }],
    ingredients: items.map((item) => ({ item, amount: 1, consumedDuringCreation: true })),
});
const doc = (id: number, name: string, ...creationSpecs: PlannerSpec[]): PlannerDoc => ({
    _id: name,
    id,
    name,
    creationSpecs,
});

const LOGS = doc(1, 'Yew logs');
const STRING = doc(2, 'Bow string');
const COINS = doc(3, 'Coins');
const UNSTRUNG = doc(4, 'Yew longbow (u)', uses('Yew logs'));
const BOW = doc(5, 'Yew longbow', uses('Yew longbow (u)', 'Bow string'));
const PLANK = doc(6, 'Yew plank', uses('Yew logs', 'Coins'));
const ALL = [LOGS, STRING, COINS, UNSTRUNG, BOW, PLANK];

type Filter = {
    id?: { $in: number[] };
    name?: { $in: string[] };
    'creationSpecs.ingredients.item'?: { $in: string[] };
};

/** Answers the three kinds of lookup the service makes, from the items above. */
function findIn(docs: PlannerDoc[], filter: Filter): PlannerDoc[] {
    const ingredients = filter['creationSpecs.ingredients.item']?.$in;
    if (filter.id) return docs.filter(({ id }) => filter.id?.$in.includes(id));
    if (ingredients) {
        return docs.filter(({ creationSpecs }) =>
            creationSpecs?.some((spec) => spec.ingredients?.some(({ item }) => ingredients.includes(String(item)))),
        );
    }
    return docs.filter(({ name }) => filter.name?.$in.includes(name));
}

const find = spyOn(OsrsboxItemModel, 'find').mockImplementation(((filter: Filter) => {
    const query = { select: () => query, lean: () => query, exec: async () => findIn(ALL, filter) };
    return query;
}) as never);

afterEach(() => find.mockClear());

async function get(search: string) {
    const headers: Record<string, string> = {};
    const url = new URL(`https://example.com/api/bank-recipes?${search}`);
    const setHeaders = (set: Record<string, string>) => void Object.assign(headers, set);
    const response = await GET({ url, request: new Request(url), setHeaders } as never);
    return { headers, body: (await response.json()) as BankRecipes };
}

const madeBy = ({ recipes }: BankRecipes) => recipes.map(({ makes }) => makes).sort();

describe('GET /api/bank-recipes', () => {
    it('follows what each recipe makes into the next', async () => {
        const { body } = await get(`id=${LOGS.id}&id=${STRING.id}`);
        expect(madeBy(body)).toEqual([UNSTRUNG.id, BOW.id, PLANK.id]);
    });

    it('leaves out recipes that need something the player lacks', async () => {
        const { body } = await get(`id=${LOGS.id}`);
        expect(madeBy(body)).toEqual([UNSTRUNG.id, PLANK.id]);
    });

    it('lets shared caches keep the answer', async () => {
        const { headers } = await get(`id=${LOGS.id}`);
        expect(headers).toEqual({ ...PRICE_CACHE_HEADERS });
    });

    it.each([
        ['no ids', ''],
        ['a word', 'id=abc'],
        ['a fraction', 'id=1.5'],
        ['a negative number', 'id=-1'],
        ['too many ids', Array.from({ length: MAX_SUPPLIES + 1 }, (_, id) => `id=${id}`).join('&')],
    ])('turns away %s without touching the database', async (_, search) => {
        await expect(get(search)).rejects.toMatchObject({ status: 400 });
        expect(find).not.toHaveBeenCalled();
    });
});
