/**
 * The most different supplies one request can name. A full bank is 1,410 items, so this fits two.
 * @see https://oldschool.runescape.wiki/w/Bank_spaces
 */
export const MAX_SUPPLIES = 3_000;

/** An item id and the largest quantity the game allows, with the marks around them, as a form sends them. */
const LONGEST_SUPPLY_BYTES = 40;

/** The longest request body a route reads: the most supplies, each as long as one can be. */
export const MAX_QUERY_BODY_BYTES = MAX_SUPPLIES * LONGEST_SUPPLY_BYTES;
