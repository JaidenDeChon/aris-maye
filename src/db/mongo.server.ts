import mongoose from 'mongoose';

/**
 * The database connection. Server-only (`.server` in the name), so SvelteKit fails the build if
 * client code ever imports it.
 *
 * Settings are read at run time from the environment passed in, or `process.env`, and never from
 * `import.meta.env`: Vite replaces `import.meta.env` with an object holding every `VITE_*` value at
 * build time, which wrote the database password into the server bundle and was one client import
 * away from shipping it to every visitor. See docs/security/security-standard.md §4.
 *
 * The variable names keep their `VITE_` prefix only so nothing has to be renamed on Netlify or in
 * `.env` at the same time as this change. The standard asks for a rename to plain `MONGO_*`; both
 * spellings are read, the plain one first.
 */
type Env = Record<string, string | undefined>;

function setting(env: Env, name: string): string {
    return (env[`MONGO_${name}`] ?? env[`VITE_MONGO_${name}`] ?? '').trim();
}

export function mongoConnectionString(env: Env): string {
    // Used as written, as before: a password with URI characters in it must be stored escaped.
    const user = setting(env, 'USERNAME');
    const pw = setting(env, 'PASSWORD');
    const cluster = setting(env, 'DB_CLUSTER_NAME');
    const host = setting(env, 'DB_HOST');
    const dbName = setting(env, 'DB_DB_NAME');
    return `mongodb+srv://${user}:${pw}@${cluster}.${host}/${dbName}?retryWrites=true&w=majority`;
}

/**
 * Connects once. SvelteKit passes `$env/dynamic/private` (which also reads `.env` under `vite dev`);
 * Bun scripts and the Netlify function use `process.env`.
 */
export async function startMongo(env: Env = process.env): Promise<void> {
    try {
        console.log('Connecting to MongoDB...');
        await mongoose.connect(mongoConnectionString(env));
    } catch (error) {
        // The driver's message can include the host; never the password, which stays in the URI.
        console.error('MongoDB connection error:', error instanceof Error ? error.message : error);
        throw error;
    }
}

export const db = mongoose.connection;
