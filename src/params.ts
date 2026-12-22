// @migration-task 'src/params' contains entries that are not parameter matchers (xpSkill.test.ts) and was left in place - migrate them and delete the directory manually
import { defineParams } from '@sveltejs/kit/params';
import { skillTreeSlugs } from '#lib/constants/skill-tree-pages.ts';
import { findXpGuideSkill } from '#lib/constants/guides.ts';

function matchInteger(param: string): boolean {
    return /^\d+$/.test(param);
}

function matchSkill(param: string): boolean {
    const normalized = param.trim().toLowerCase();

    return skillTreeSlugs.includes(normalized);
}

/** The skills with a cheapest-XP guide page, in any casing. */
function matchXpSkill(param: string): boolean {
    return findXpGuideSkill(param) !== undefined;
}

export const params = defineParams({
    integer: (param) => (matchInteger(param) ? param : undefined),
    skill: (param) => (matchSkill(param) ? param : undefined),
    xpSkill: (param) => (matchXpSkill(param) ? param : undefined),
});
