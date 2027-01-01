import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { MAX_SUPPLIES } from '#lib/constants/supplies.ts';
import { OsrsboxItemModel } from '#lib/models/mongo-schemas/osrsbox-db-item-schema.ts';
import { GET, POST } from './+server';

const select = { fields: {} };
const find = spyOn(OsrsboxItemModel, 'find').mockImplementation(((filter: { id: { $in: number[] } }) => {
    const query = {
        select: (fields: object) => ((select.fields = fields), query),
        lean: () => query,
        exec: async () => filter.id.$in.map((id) => ({ id })),
    };
    return query;
}) as never);

afterEach(() => find.mockClear());

const URL_BASE = 'https://example.com/api/game-items';
const idParams = (count: number) => new URLSearchParams(Array.from({ length: count }, (_, id) => ['id', String(id)]));

function event(request: Request) {
    return { request, url: new URL(request.url) } as never;
}

describe('/api/game-items by id', () => {
    it('answers ids in the body like ids in the address', async () => {
        const fromUrl = await GET(event(new Request(`${URL_BASE}?${idParams(3)}`)));
        const fromBody = await POST(event(new Request(URL_BASE, { method: 'POST', body: idParams(3) })));
        expect(await fromBody.json()).toEqual(await fromUrl.json());
    });

    it('reads only what a list shows when asked for a summary', async () => {
        await GET(event(new Request(`${URL_BASE}?id=1&summary=1`)));
        expect(select.fields).toEqual({ id: 1, name: 1, icon: 1, examine: 1 });
        await GET(event(new Request(`${URL_BASE}?id=1`)));
        expect(select.fields).toEqual({});
    });

    it('turns away more ids than any bank holds without touching the database', async () => {
        const request = new Request(URL_BASE, { method: 'POST', body: idParams(MAX_SUPPLIES + 1) });
        await expect((async () => POST(event(request)))()).rejects.toMatchObject({ status: 400 });
        expect(find).not.toHaveBeenCalled();
    });
});
