// Loaded before every script of the test. Sends every database connection to the throwaway MongoDB in
// this run, and lets web requests reach only the wiki and the site's public item pages.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';

const LOCAL = 'mongodb://127.0.0.1:27017';
const CACHE = process.env.TEST_CACHE ?? '/tmp/real-wiki-cache';
const GAP_MS = Number(process.env.TEST_GAP_MS ?? 500);
const REFUSED = [403, 429];

const toLocal = (uri: string) => `${LOCAL}/${new URL(uri).pathname.slice(1)}?retryWrites=false`;
const connect = mongoose.connect.bind(mongoose);
const createConnection = mongoose.createConnection.bind(mongoose);
mongoose.connect = ((uri: string, options: object) => connect(toLocal(uri), options)) as typeof mongoose.connect;
mongoose.createConnection = ((uri: string, options: object) =>
    createConnection(toLocal(uri), options)) as typeof mongoose.createConnection;

mkdirSync(CACHE, { recursive: true });
const realFetch = globalThis.fetch;
let nextAt = 0;

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname !== 'oldschool.runescape.wiki') throw new Error(`Not allowed in this test: ${url.hostname}`);

    // Items that share a wiki page are answered from the first read of it, so each page is asked for once.
    const file = `${CACHE}/${createHash('sha1').update(url.href).digest('hex')}`;
    if (existsSync(file)) return new Response(readFileSync(file), { headers: { 'content-type': 'application/json' } });

    const wait = Math.max(0, nextAt - Date.now());
    nextAt = Math.max(Date.now(), nextAt) + GAP_MS;
    await new Promise((resolve) => setTimeout(resolve, wait));

    const response = await realFetch(url, init);
    appendFileSync(`${CACHE}/requests.log`, `${response.status}\n`);
    if (REFUSED.includes(response.status)) {
        console.error(`STOPPED: the wiki answered ${response.status} ${response.statusText}`);
        writeFileSync(`${CACHE}/refused`, String(response.status));
        process.exit(3);
    }
    if (!response.ok) return response;
    const body = Buffer.from(await response.arrayBuffer());
    writeFileSync(file, body);
    return new Response(body, { headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
