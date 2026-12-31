/**
 * Formats a number with thousands separators for human-friendly display.
 */
export function formatWithCommas(value?: number | null): string {
    if (value === null || value === undefined) return '';
    return value.toLocaleString('en-US');
}

/** Below this, gp keeps a decimal. */
const SMALL_GP = 10;

/**
 * Rounds gp the way the site shows it: whole, or to one decimal under 10. Items made in batches earn
 * a fraction of a gp each, which would otherwise read as nothing.
 */
export function roundGp(value: number): number {
    const rounded = Math.abs(value) < SMALL_GP ? Math.round(value * 10) / 10 : Math.round(value);
    // Never -0, which prints as "-0".
    return rounded || 0;
}

/** A gp amount with commas, such as 12,400 or 0.4. */
export function formatGp(value: number): string {
    return formatWithCommas(roundGp(value));
}

/** An amount to two decimals at most: 15, 0.75, 1.33. */
export function formatAmount(amount: number): string {
    return amount.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export default formatWithCommas;
