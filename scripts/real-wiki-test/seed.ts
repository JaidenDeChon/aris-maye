// Copies the items the live site shows, recipes included, into two throwaway databases.
import mongoose from 'mongoose';

const SITE = process.env.TEST_SITE ?? 'https://aris-maye.com';
const LAST_ID = Number(process.env.TEST_LAST_ID ?? 34_000);
const IDS_PER_REQUEST = 200;
const GAP_MS = 750;
const { ObjectId } = mongoose.Types;

type Json = Record<string, unknown>;
const items: Json[] = [];
for (let from = 0; from < LAST_ID; from += IDS_PER_REQUEST) {
    const query = Array.from({ length: IDS_PER_REQUEST }, (_, index) => `id=${from + index}`).join('&');
    const response = await fetch(`${SITE}/api/game-items?${query}`, { headers: { 'User-Agent': 'osrs-recipe-check/1.0' } });
    if (!response.ok) throw new Error(`The site answered ${response.status} for items from ${from}`);
    for (const { icon: _icon, volumeHistory: _history, ...item } of (await response.json()) as Json[]) {
        const specs = (item.creationSpecs ?? []) as { ingredients?: { item: string }[] }[];
        items.push({
            ...item,
            icon: 'x',
            _id: new ObjectId(String(item._id)),
            creationSpecs: specs.map((spec) => ({
                ...spec,
                ingredients: (spec.ingredients ?? []).map((it) => ({ ...it, item: new ObjectId(String(it.item)) })),
            })),
        });
    }
    await new Promise((resolve) => setTimeout(resolve, GAP_MS));
}
if (!items.length) throw new Error('The site sent no items.');

const client = await mongoose.createConnection('mongodb://127.0.0.1:27017/').asPromise();
for (const name of ['osrsbox-dev', 'osrsbox-prod', 'start']) {
    await client.useDb(name).db!.dropDatabase();
    await client.useDb(name).db!.collection('items').insertMany(items as never[]);
}
await client.close();
console.log(`Seeded ${items.length} items, ${items.filter((it) => (it.creationSpecs as unknown[]).length).length} with recipes.`);
