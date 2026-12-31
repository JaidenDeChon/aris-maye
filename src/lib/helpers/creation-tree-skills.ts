/**
 * Works out the skill levels an item's whole recipe tree needs, not just its last step.
 *
 * A recipe needs its own levels plus those of each ingredient that has recipes. An item with several
 * recipes needs, for each skill, the lowest level any of them asks for, since a player can pick.
 */
import type { GameItemCreationSpecs } from '#lib/models/osrsbox-db-item.ts';

/** Levels by lower-case skill name. */
export type SkillLevels = Record<string, number>;

/** The parts of a stored recipe the levels depend on. */
type RecipeNode = Partial<Pick<GameItemCreationSpecs, 'requiredSkills' | 'ingredients'>>;

function raiseTo(target: SkillLevels, skill: string, level: number): void {
    const key = skill.trim().toLowerCase();
    const whole = Math.floor(Number(level));
    if (key && whole > (target[key] ?? 0)) target[key] = whole;
}

/**
 * Finds the levels each recipe's tree needs.
 * @param recipesByItem - Every item's recipes, keyed by the item's `_id` as a string.
 * @returns The levels for each item's recipes in order, null where a recipe needs none, and how many
 * times a recipe was found to contain itself. Those loops are cut where they close.
 */
export function computeTreeMinSkills(recipesByItem: ReadonlyMap<string, readonly RecipeNode[]>): {
    levels: Map<string, (SkillLevels | null)[]>;
    cycles: number;
} {
    const recipeLevels = new Map<string, SkillLevels>();
    const itemLevels = new Map<string, SkillLevels>();
    let cycles = 0;

    function levelsForRecipe(itemId: string, index: number, open: Set<string>): SkillLevels {
        const key = `${itemId}:${index}`;
        const known = recipeLevels.get(key);
        if (known) return known;
        if (open.has(key)) {
            cycles += 1;
            return {};
        }

        open.add(key);
        const recipe = recipesByItem.get(itemId)?.[index];
        const levels: SkillLevels = {};
        for (const { skillName, skillLevel } of recipe?.requiredSkills ?? []) raiseTo(levels, skillName, skillLevel);
        for (const ingredient of recipe?.ingredients ?? []) {
            if (!ingredient?.item) continue;
            for (const [skill, level] of Object.entries(levelsForItem(String(ingredient.item), open))) {
                raiseTo(levels, skill, level);
            }
        }
        open.delete(key);

        recipeLevels.set(key, levels);
        return levels;
    }

    function levelsForItem(itemId: string, open: Set<string>): SkillLevels {
        const known = itemLevels.get(itemId);
        if (known) return known;

        const options = (recipesByItem.get(itemId) ?? []).map((_, index) => levelsForRecipe(itemId, index, open));
        const levels: SkillLevels = {};
        for (const skill of new Set(options.flatMap((option) => Object.keys(option)))) {
            const lowest = Math.min(...options.map((option) => option[skill] ?? 0));
            if (lowest > 0) levels[skill] = lowest;
        }

        itemLevels.set(itemId, levels);
        return levels;
    }

    const levels = new Map<string, (SkillLevels | null)[]>();
    for (const itemId of [...recipesByItem.keys()].sort()) {
        const forItem = (recipesByItem.get(itemId) ?? []).map((_, index) => {
            const needed = levelsForRecipe(itemId, index, new Set());
            return Object.keys(needed).length ? needed : null;
        });
        levels.set(itemId, forItem);
    }
    return { levels, cycles };
}
