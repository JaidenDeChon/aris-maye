/** The most different supplies one plan takes, which keeps the recipe search quick. */
export const MAX_PLANNER_SUPPLIES = 500;

/** The choices for how much gp a player will give up for each XP. Infinity means any amount. */
export const COST_LIMITS = [10, 100, Infinity] as const;

/**
 * Well above what trainers usually pay, so it only rules out waste, such as grinding a 5,000 gp herb
 * into paste for 6 XP because nothing else in the bank goes with it.
 */
export const DEFAULT_COST_LIMIT = 100;
