/**
 * Recipes that make several items at once.
 *
 * Recipe data doesn't say how many a recipe makes, and the rest of the site counts every recipe as
 * making one. That's close enough to compare most items, but a plan that turns 100 bars into 100
 * arrowtips instead of 1,500 would call it a huge loss. These are the batches the wiki lists.
 * @see https://oldschool.runescape.wiki/w/Smithing
 * @see https://oldschool.runescape.wiki/w/Fletching
 * @see https://oldschool.runescape.wiki/w/Bolt_tips
 * @see https://oldschool.runescape.wiki/w/Amethyst
 * @see https://oldschool.runescape.wiki/w/Guam_tar
 */
export type RecipeBatch = {
    /** Matches the name of the item made. */
    name: RegExp;
    /** How many come from one of the ingredient there's least of: 4 cannonballs from each bar. */
    amount: number;
    /**
     * The XP that `amount` goes with, where better materials make more. Normal logs give 15 arrow
     * shafts and 5 XP, oak logs 30 and 10, and so on up.
     */
    perXp?: number;
};

/** The first match wins, so the exceptions come before the rule they break. */
export const RECIPE_BATCHES: readonly RecipeBatch[] = [
    { name: /^Arrow shaft$/, amount: 15, perXp: 5 },
    { name: /^Javelin shaft$/, amount: 15 },
    { name: /^Amethyst dart tip$/, amount: 8 },
    { name: /^Amethyst bolt tips$/, amount: 15 },
    { name: /^Onyx bolt tips$/, amount: 24 },
    { name: /^Pearl bolt tips$/, amount: 6 },
    { name: /^\w+ bolt tips$/, amount: 12 },
    { name: /^\w+ arrowtips$/, amount: 15 },
    { name: /^\w+ dart tip$/, amount: 10 },
    { name: /^\w+ bolts ?\(unf\)$/, amount: 10 },
    { name: /^\w+ javelin (?:heads|tips)$/, amount: 5 },
    { name: /^\w+ nails$/, amount: 15 },
    { name: /^(?:Bronze|Iron|Steel|Mithril|Adamant|Rune) knife$/, amount: 5 },
    { name: /^(?:\w+ )?cannonball$/i, amount: 4 },
    { name: /^\w+ tar$/, amount: 15 },
];

/** How many doses a freshly mixed potion has. @see https://oldschool.runescape.wiki/w/Herblore */
export const MIXED_POTION_DOSES = 3;

/** The potions that come out with a fourth dose, because they start from coconut milk. */
export const FOUR_DOSE_POTIONS = {
    /** Matches Antidote+ and Antidote++. @see https://oldschool.runescape.wiki/w/Antidote++ */
    name: /^Antidote\+/,
    doses: 4,
} as const;
