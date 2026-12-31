// Prints every recipe on the page of every item that has one, as the importer reads it. Pages come from the
// files the run has already read, so this asks the wiki for nothing new.
import mongoose from 'mongoose';
import { wikiTitleCandidates } from '../../src/lib/helpers/wiki-page-title';
import { getCreationMethodsForItem } from '../osrs-wiki-creation';

const client = await mongoose.createConnection('mongodb://127.0.0.1:27017/').asPromise();
const items = await client.useDb('start').db!.collection('items').find({ 'creationSpecs.0': { $exists: true } }).toArray();
const seen = new Set<string>();
for (const item of items) {
    for (const title of wikiTitleCandidates(item as never)) {
        const methods = await getCreationMethodsForItem(title).catch(() => []);
        if (!methods.length) continue;
        if (!seen.has(title)) {
            const recipes = methods.map(({ materials, products }) => [
                materials.filter((m) => m.consumed).map((m) => [m.item.name, m.quantity]),
                products.map((p) => [p.item.name, p.quantity]),
            ]);
            console.log(`@@P ${JSON.stringify([title, recipes])}`);
        }
        seen.add(title);
        break;
    }
}
await client.close();
