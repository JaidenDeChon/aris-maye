import { getPrimaryCreationSpec } from '#lib/helpers/creation-specs.ts';
import { formatAmount } from '#lib/helpers/format-number.ts';
import { outputAmount } from '#lib/helpers/recipe-output.ts';
import { skillLabel } from '#lib/helpers/homepage.ts';
import type { IOsrsboxItemWithMeta } from '#lib/models/osrsbox-db-item.ts';

export function hasRecipe(item: Pick<IOsrsboxItemWithMeta, 'creationSpecs'>): boolean {
    return (item.creationSpecs?.length ?? 0) > 0;
}

/**
 * The skill, level and XP of an item's main recipe, as shown in its title, description and share
 * image. The XP is for making one, like the item page's.
 */
export function recipeFacts(item: IOsrsboxItemWithMeta) {
    const spec = getPrimaryCreationSpec(item);
    const requirement = spec?.requiredSkills?.find(
        (req) => req.skillName && typeof req.skillLevel === 'number' && Number.isFinite(req.skillLevel),
    );
    const xp = spec?.experienceGranted?.find(
        (grant) => grant.skillName && typeof grant.experienceAmount === 'number' && grant.experienceAmount > 0,
    );
    return {
        skill: requirement ? skillLabel(requirement.skillName) : null,
        level: requirement?.skillLevel ?? null,
        xp: xp ? `${formatAmount(xp.experienceAmount / outputAmount(spec))} ${skillLabel(xp.skillName)} XP` : null,
    };
}
