// Prints the recipes before and after, and the wiki's own data, one JSON line each, to be checked by hand.
import mongoose from 'mongoose';
import { fetchWikiItems } from '../osrs-wiki-bucket';
import { rawRecipes } from './raw-recipes';

const client = await mongoose.createConnection('mongodb://127.0.0.1:27017/').asPromise();
const read = (db: string) => client.useDb(db).db!.collection('items').find().sort({ id: 1 }).toArray();
const [start, dev, prod] = [await read('start'), await read('osrsbox-dev'), await read('osrsbox-prod')];
const numberOf = new Map(start.map((it) => [String(it._id), it.id as number]));

type Spec = Record<string, never> & { ingredients: { item: unknown; amount: number; consumedDuringCreation: boolean }[] };
const compact = (specs: Spec[]) =>
    specs.map((s) => ({
        l: (s.requiredSkills as { skillName: string; skillLevel: number }[]).map((r) => [r.skillName, r.skillLevel]),
        x: (s.experienceGranted as { skillName: string; experienceAmount: number }[]).map((r) => [r.skillName, r.experienceAmount]),
        i: s.ingredients.map((r) => [numberOf.get(String(r.item)) ?? String(r.item), r.amount, r.consumedDuringCreation ? 1 : 0]),
        o: s.outputAmount,
        t: s.treeMinSkills,
    }));
const line = (tag: string, value: unknown) => console.log(`@@${tag} ${JSON.stringify(value)}`);

let otherFields = 0;
let prodDiffers = 0;
start.forEach((it, index) => {
    const d = dev[index];
    line('I', [it.id, it.name, it.wiki_name, it.wiki_page_title, it.wiki_version, it.duplicate, it.tradeable_on_ge, it.highPrice ?? null]);
    if (it.creationSpecs.length || d.creationSpecs.length) line('R', [it.id, compact(it.creationSpecs), compact(d.creationSpecs)]);
    if (!Bun.deepEquals({ ...it, creationSpecs: 0 }, { ...d, creationSpecs: 0 })) otherFields += 1;
    if (!Bun.deepEquals(d, prod[index])) prodDiffers += 1;
});
line('SUMMARY', { items: start.length, dev: dev.length, prod: prod.length, otherFields, prodDiffers });
for (const row of await rawRecipes()) line('W', [row.page_name, row.uses_tool, row.production_json]);
for (const row of await fetchWikiItems()) line('N', [row.page_name, row.item_name, row.item_id, row.default_version]);
await client.close();
