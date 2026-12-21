import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { SECURITY_HEADERS } from './security-headers';

// The CDN's copy of the headers lives in netlify.toml; this keeps it from drifting from the app's.
test('netlify.toml sends the same security headers as the app', () => {
    const toml = readFileSync(new URL('../../../netlify.toml', import.meta.url), 'utf8');
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        expect(toml).toContain(`${name} = "${value}"`);
    }
});
