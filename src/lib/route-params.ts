import { skillTreeSlugs } from '#lib/constants/skill-tree-pages.ts';
import { findXpGuideSkill } from '#lib/constants/guides.ts';

/** The checks behind the route param matchers in `src/params.ts`, kept here so they can be tested. */

export function matchInteger(param: string): boolean {
    return /^\d+$/.test(param);
}

export function matchSkill(param: string): boolean {
    const normalized = param.trim().toLowerCase();
    return skillTreeSlugs.includes(normalized);
}

/** The skills with a cheapest-XP guide page, in any casing. */
export function matchXpSkill(param: string): boolean {
    return findXpGuideSkill(param) !== undefined;
}
