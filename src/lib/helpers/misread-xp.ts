/**
 * Corrects XP that was stored too low.
 *
 * The importer used to stop reading at the first comma, so a recipe that gives 2,000 XP was stored with 2.
 */
import type { GameItemCreationExperienceGranted } from '#lib/models/osrsbox-db-item.ts';
import { nameKey } from '#lib/helpers/wiki-ingredient-names.ts';

/** What the importer used to make of an amount, which the wiki writes with commas: 2 for 2,000. */
const readToFirstComma = (amount: number) => Number(amount.toLocaleString('en-US').split(',')[0]);

/**
 * Puts right the amounts that were cut off at a comma, and leaves any other difference alone.
 * @param stored - The XP stored with a recipe.
 * @param wiki - The XP the wiki lists for the same recipe.
 * @returns The corrected XP, or the stored list itself when nothing in it was cut off.
 */
export function correctMisreadXp(
    stored: GameItemCreationExperienceGranted[],
    wiki: GameItemCreationExperienceGranted[],
): GameItemCreationExperienceGranted[] {
    const corrected = stored.map((xp) => {
        const listed = wiki.find(({ skillName }) => nameKey(skillName) === nameKey(xp.skillName));
        if (!listed || xp.experienceAmount === listed.experienceAmount) return xp;
        if (xp.experienceAmount !== readToFirstComma(listed.experienceAmount)) return xp;
        return { ...xp, experienceAmount: listed.experienceAmount };
    });
    return corrected.some((xp, index) => xp !== stored[index]) ? corrected : stored;
}
