import { describe, expect, it } from 'bun:test';
import { parseRepairArgs } from './repair-cli';

describe('parseRepairArgs', () => {
    it('writes only with --apply', () => {
        expect(parseRepairArgs(['--db=osrsbox-dev'])).toEqual({ apply: false, dbName: 'osrsbox-dev' });
        expect(parseRepairArgs(['--db=osrsbox-dev', '--apply'])).toEqual({ apply: true, dbName: 'osrsbox-dev' });
    });

    it('insists on a database, and stops at an option it does not know', () => {
        expect(() => parseRepairArgs(['--apply'])).toThrow('Pass --db=<name>');
        expect(() => parseRepairArgs(['--db=osrsbox-dev', '--aply'])).toThrow('Unknown option(s): --aply');
    });
});
