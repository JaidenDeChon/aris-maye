import { defineParams } from '@sveltejs/kit/params';
import { matchInteger, matchSkill, matchXpSkill } from '#lib/route-params.ts';

export const params = defineParams({
    integer: (param) => (matchInteger(param) ? param : undefined),
    skill: (param) => (matchSkill(param) ? param : undefined),
    xpSkill: (param) => (matchXpSkill(param) ? param : undefined),
});
