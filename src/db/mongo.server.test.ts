import { describe, expect, test } from 'bun:test';
import { mongoConnectionString } from './mongo.server';

describe('mongoConnectionString', () => {
    const base = {
        VITE_MONGO_USERNAME: 'site',
        VITE_MONGO_PASSWORD: 'secret',
        VITE_MONGO_DB_CLUSTER_NAME: 'cluster0',
        VITE_MONGO_DB_HOST: 'abcde.mongodb.net',
        VITE_MONGO_DB_DB_NAME: 'osrsbox',
    };

    test('reads the existing VITE_ names', () => {
        expect(mongoConnectionString(base)).toBe(
            'mongodb+srv://site:secret@cluster0.abcde.mongodb.net/osrsbox?retryWrites=true&w=majority',
        );
    });

    test('prefers the plain MONGO_ names', () => {
        expect(mongoConnectionString({ ...base, MONGO_DB_DB_NAME: 'osrsbox-prod' })).toContain('/osrsbox-prod?');
    });
});
