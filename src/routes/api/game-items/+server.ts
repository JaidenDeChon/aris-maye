import { error, type RequestHandler } from '@sveltejs/kit';
import { MAX_SUPPLIES } from '#lib/constants/supplies.ts';
import { readQueryParams } from '#lib/server/query-params.ts';
import {
    getGameItems,
    getPaginatedGameItems,
    parseSortOrder,
    type GameItemFilter,
    type GameItemSortOrder,
    type PlayerSupplies,
    type PlayerSkillLevels,
} from '#lib/services/game-item-mongo-service.server.ts';

/** Lists items: the ones named by `id`, or a page of the ones that match the filters. */
const listItems: RequestHandler = async (event) => {
    const params = await readQueryParams(event);
    const ids = params.getAll('id');

    if (ids.length > 0) {
        if (ids.length > MAX_SUPPLIES) error(400, `Send at most ${MAX_SUPPLIES} ids.`);
        const gameItems = await getGameItems(ids, params.get('summary') === '1');
        return new Response(JSON.stringify(gameItems));
    }

    const page = Number(params.get('page')) || 1;
    const perPage = Number(params.get('perPage')) || 50;
    const filter = (params.get('filter') ?? undefined) as GameItemFilter | undefined;
    const sortOrder: GameItemSortOrder = parseSortOrder(params.get('order'));
    const skill = params.get('skill');
    const skillLevelsParam = params.get('skillLevels');
    let skillLevels: PlayerSkillLevels | undefined;
    const suppliesParam = params.get('supplies');
    let supplies: PlayerSupplies | undefined;
    const suppliesActive = params.get('suppliesActive') === '1';
    const profitMode = params.get('profitMode') === '1';
    const ironman = params.get('ironman') === '1';

    if (skillLevelsParam) {
        try {
            const parsed = JSON.parse(skillLevelsParam) as PlayerSkillLevels;
            if (parsed && typeof parsed === 'object') {
                skillLevels = Object.fromEntries(
                    Object.entries(parsed)
                        .map(([skill, level]) => [skill, Number(level)])
                        .filter(([, level]) => Number.isFinite(level)),
                );
            }
        } catch (error) {
            console.warn('Failed to parse skillLevels query param', error);
        }
    }

    if (suppliesParam) {
        try {
            const parsed = JSON.parse(suppliesParam) as PlayerSupplies;
            if (parsed && typeof parsed === 'object') {
                const entries = Object.entries(parsed)
                    .map(([id, quantity]): [string, number] => [String(id), Math.floor(Number(quantity))])
                    .filter(([, quantity]) => Number.isFinite(quantity) && quantity > 0)
                    .slice(0, MAX_SUPPLIES);
                if (entries.length) supplies = Object.fromEntries(entries);
            }
        } catch (error) {
            console.warn('Failed to parse supplies query param', error);
        }
    }

    const paginated = await getPaginatedGameItems({
        page,
        perPage,
        filter,
        sortOrder,
        skillLevels,
        skill,
        supplies,
        suppliesActive,
        profitMode,
        ironman,
    });
    return new Response(JSON.stringify(paginated));
};

export const GET = listItems;
/** For supplies too long for an address. It only reads, like GET. */
export const POST = listItems;
