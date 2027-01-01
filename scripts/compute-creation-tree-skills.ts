import mongoose from 'mongoose';
import { OsrsboxItemModel } from '../src/lib/models/mongo-schemas/osrsbox-db-item-schema';
import { computeTreeMinSkills, type SkillLevels } from '../src/lib/helpers/creation-tree-skills';
import type { GameItemCreationSpecs } from '../src/lib/models/osrsbox-db-item';

const user = process.env.VITE_MONGO_USERNAME;
const pw = process.env.VITE_MONGO_PASSWORD;
const cluster = process.env.VITE_MONGO_DB_CLUSTER_NAME;
const host = process.env.VITE_MONGO_DB_HOST;
const dbName = process.env.VITE_MONGO_DB_DB_NAME || 'osrsbox';
const prepend = 'mongodb+srv';
const append = '?retryWrites=true&w=majority';
const connectionString = `${prepend}://${user}:${pw}@${cluster}.${host}/${dbName}${append}`;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const limitArg = args.find((arg) => arg.startsWith('--limit='));
const startArg = args.find((arg) => arg.startsWith('--start='));
const limit = limitArg ? Math.max(1, Number(limitArg.split('=')[1])) : null;
const startId = startArg ? startArg.split('=')[1] : null;

async function run() {
    if (!user || !pw || !cluster || !host) {
        console.error(
            'Missing Mongo env vars. Ensure VITE_MONGO_USERNAME, VITE_MONGO_PASSWORD, VITE_MONGO_DB_CLUSTER_NAME, and VITE_MONGO_DB_HOST are set.',
        );
        process.exit(1);
    }

    await mongoose.connect(connectionString);

    const docs = await OsrsboxItemModel.find({}, { _id: 1, creationSpecs: 1 })
        .lean<{ _id: mongoose.Types.ObjectId; creationSpecs?: GameItemCreationSpecs[] }[]>()
        .exec();

    const recipesByItem = new Map(docs.map((doc) => [String(doc._id), doc.creationSpecs ?? []]));
    const { levels, cycles } = computeTreeMinSkills(recipesByItem);

    const ids = Array.from(recipesByItem.keys()).sort();
    const total = limit ? Math.min(limit, ids.length) : ids.length;
    let processed = 0;
    let batch: mongoose.mongo.AnyBulkWriteOperation[] = [];

    for (const id of ids) {
        if (startId && id <= startId) continue;
        if (limit && processed >= limit) break;
        processed += 1;

        // The rest of each recipe is carried over as it is, so a field this script doesn't know isn't lost.
        const updatedSpecs = (recipesByItem.get(id) ?? []).map((spec, index) => {
            // Drop the retired treeMaxSkills field so the write clears it.
            const rest = { ...spec } as GameItemCreationSpecs & { treeMaxSkills?: SkillLevels | null };
            delete rest.treeMaxSkills;
            return { ...rest, treeMinSkills: levels.get(id)?.[index] ?? null };
        });

        if (!dryRun) {
            batch.push({
                updateOne: {
                    filter: { _id: new mongoose.Types.ObjectId(id) },
                    update: {
                        $set: {
                            creationSpecs: updatedSpecs,
                        },
                        $unset: {
                            creationTreeMinSkills: '',
                            creationTreeMaxSkills: '',
                        },
                    },
                },
            });
        }

        if (batch.length >= 500) {
            await OsrsboxItemModel.collection.bulkWrite(batch, { ordered: false });
            batch = [];
        }

        if (processed % 500 === 0 || processed === total) {
            console.log(`[creation-tree-skills] Processed ${processed}/${total}`);
        }
    }

    if (!dryRun && batch.length) {
        await OsrsboxItemModel.collection.bulkWrite(batch, { ordered: false });
    }

    if (!dryRun) {
        await OsrsboxItemModel.collection.updateMany(
            {
                $or: [{ creationTreeMinSkills: { $exists: true } }, { creationTreeMaxSkills: { $exists: true } }],
            },
            {
                $unset: {
                    creationTreeMinSkills: '',
                    creationTreeMaxSkills: '',
                },
            },
        );
    }

    if (cycles) {
        console.warn(`[creation-tree-skills] Detected ${cycles} cycle hits. Consider running find-ingredient-cycles.`);
    }

    await mongoose.disconnect();
    console.log(`[creation-tree-skills] Done. Dry run: ${dryRun ? 'true' : 'false'}.`);
}

run().catch(async (err) => {
    console.error('[creation-tree-skills] Failed:', err);
    await mongoose.disconnect();
    process.exit(1);
});
