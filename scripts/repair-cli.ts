/** What the recipe repairs share: their options, the database they connect to and the backup they write. */
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import type { GameItemCreationSpecs } from '../src/lib/models/osrsbox-db-item';

// The driver's own bson: a separate `bson` install can be another major, and bson refuses to
// serialise values made by a different major (BSONVersionError).
const { EJSON } = mongoose.mongo.BSON;

const DB_OPTION = '--db=';
const APPLY_OPTION = '--apply';

/** Reads the options of a repair, which only lists what it would do unless `apply` is set. */
export function parseRepairArgs(args: string[]): { apply: boolean; dbName: string } {
    const unknown = args.filter((arg) => arg !== APPLY_OPTION && !arg.startsWith(DB_OPTION));
    if (unknown.length) throw new Error(`Unknown option(s): ${unknown.join(' ')}`);

    // Always named, never taken from .env: a repair writes, and one run is for dev and the next for prod.
    const dbName = args.find((arg) => arg.startsWith(DB_OPTION))?.slice(DB_OPTION.length);
    if (!dbName) throw new Error(`Pass ${DB_OPTION}<name>, for example ${DB_OPTION}osrsbox-dev.`);

    return { apply: args.includes(APPLY_OPTION), dbName };
}

/** The address of a database on the cluster that .env names. */
export function mongoUri(dbName: string): string {
    const user = process.env.VITE_MONGO_USERNAME;
    const pw = process.env.VITE_MONGO_PASSWORD;
    const cluster = process.env.VITE_MONGO_DB_CLUSTER_NAME;
    const host = process.env.VITE_MONGO_DB_HOST;
    if (!user || !pw || !cluster || !host) throw new Error('Missing MongoDB env vars.');
    return `mongodb+srv://${user}:${pw}@${cluster}.${host}/${dbName}?retryWrites=true&w=majority`;
}

type BackedUpItem = {
    _id: mongoose.Types.ObjectId;
    id: number;
    name: string;
    creationSpecs?: GameItemCreationSpecs[];
};

/**
 * Saves the recipes of the items about to change, in the form `restore-creation-specs` reads, and says how
 * to put them back.
 */
export function backUpRecipes(
    items: BackedUpItem[],
    { dbName, backupDir, say }: { dbName: string; backupDir: string; say: (line: string) => void },
): void {
    const file = path.join(backupDir, `creationSpecs-${dbName}-${Date.now()}.jsonl`);
    const lines = items.map(({ _id, id, name, creationSpecs }) =>
        EJSON.stringify({ _id, id, name, creationSpecs }, { relaxed: false }),
    );
    // `wx` fails rather than writing over an earlier backup.
    fs.writeFileSync(file, `${lines.join('\n')}\n`, { encoding: 'utf8', flag: 'wx' });
    say(`Saved the recipes as they were to ${file}`);
    say(`Undo with: bun run restore-creation-specs -- --db=${dbName} --file=${file} --apply`);
}
