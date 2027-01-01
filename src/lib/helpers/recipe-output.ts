/**
 * How many items one go at a recipe makes.
 *
 * A recipe's ingredients and XP are for one go, and one go can make several items: 15 headless
 * arrows and 15 arrowtips make 15 arrows. Every figure the site shows is per item, so costs and XP
 * are divided by this. It can be a fraction: mixing a prayer potion makes 3 doses, which is three
 * quarters of a Prayer potion(4).
 */
import { formatAmount } from '#lib/helpers/format-number.ts';
import type { GameItemCreationSpecs } from '#lib/models/osrsbox-db-item.ts';

/** What a recipe counts as making when it was imported before amounts were stored. */
const DEFAULT_OUTPUT_AMOUNT = 1;

/** Whether a value can be stored as a recipe's amount: any number above zero. */
export function isOutputAmount(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** How many of its item one go at a recipe makes. */
export function outputAmount(spec: Pick<GameItemCreationSpecs, 'outputAmount'> | null | undefined): number {
    const amount = spec?.outputAmount;
    return isOutputAmount(amount) ? amount : DEFAULT_OUTPUT_AMOUNT;
}

/**
 * `outputAmount` as an aggregation expression.
 * @param specPath - Path of the recipe, such as `$primarySpec`.
 */
export function outputAmountExpr(specPath: string): Record<string, unknown> {
    const stored = `${specPath}.outputAmount`;
    return { $cond: [{ $gt: [{ $ifNull: [stored, 0] }, 0] }, stored, DEFAULT_OUTPUT_AMOUNT] };
}

/** Splits "Prayer potion(3)" into its name and 3, or null for a name that doesn't end in a number. */
export function parseDoses(name: string): { potion: string; doses: number } | null {
    const match = name.trim().match(/^(.+?)\s*\((\d+)\)$/);
    const doses = Number(match?.[2]);
    return match && doses > 0 ? { potion: match[1].toLowerCase(), doses } : null;
}

/**
 * What to tell a reader about a recipe that doesn't make exactly one of its item, or null when it
 * does. The ingredient table lists one go's ingredients, so it needs saying there.
 */
export function describeOutput(name: string, amount: number): string | null {
    if (amount === DEFAULT_OUTPUT_AMOUNT) return null;
    const doses = parseDoses(name)?.doses;
    if (doses === undefined || Number.isInteger(amount)) return `This recipe makes ${formatAmount(amount)}.`;
    const made = amount * doses;
    return `This recipe makes ${formatAmount(made)} ${made === 1 ? 'dose' : 'doses'}, which is ${formatAmount(amount)} of a ${doses}-dose potion.`;
}

/** The XP one go at a recipe gives, once `$primarySpec.experienceGranted` is unwound. */
export const actionXpExpr = '$primarySpec.experienceGranted.experienceAmount';

/** The XP that comes with each item made, once `$primarySpec.experienceGranted` is unwound. */
export const itemXpExpr = { $divide: [actionXpExpr, outputAmountExpr('$primarySpec')] };

/**
 * The gp each XP costs, from an item's `creationProfit`. An item that makes money costs nothing per
 * XP; it pays you instead. An unknown profit comes out as free too, so leave those items out first.
 */
export const gpPerXpExpr = {
    $divide: [{ $max: [0, { $multiply: ['$creationProfit', -1] }] }, itemXpExpr],
};
