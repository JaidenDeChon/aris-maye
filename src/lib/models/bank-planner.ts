/**
 * What the bank to XP planner works with. The server sends the recipes a bank can reach; the plan
 * itself is worked out in the browser, so quantities and levels never leave it.
 */

/** An item the planner knows about: a supply, or something made from supplies. */
export type PlannerItem = {
    id: number;
    name: string;
    /** What one is worth if the player sells or alchs it, or null when nothing prices it. */
    value: number | null;
};

export type PlannerIngredient = { id: number; amount: number };

/** One way to make an item. Tools are left out, and coins are in `fee` rather than the ingredients. */
export type PlannerRecipe = {
    key: string;
    /** The id of the item it makes. */
    makes: number;
    /** How many each go makes. */
    amount: number;
    ingredients: PlannerIngredient[];
    /** Coins charged each go, such as a tanner's fee. */
    fee: number;
    levels: { skill: string; level: number }[];
    xp: SkillXp[];
};

export type SkillXp = { skill: string; amount: number };

export type BankRecipes = { items: PlannerItem[]; recipes: PlannerRecipe[] };

/** One line of the plan: a recipe and how many times to do it. */
export type PlanStep = {
    recipe: PlannerRecipe;
    /** How many items come out. */
    made: number;
    xp: SkillXp[];
    totalXp: number;
    /** What it does to the player's gp: what's made, less what's used and any fee. */
    gp: number;
    /** Coins spent on fees, already counted in `gp`. */
    fee: number;
    uses: PlannerIngredient[];
};

export type BankPlan = {
    /** In an order that can be followed: anything made for a later step comes before it. */
    steps: PlanStep[];
    /** XP per skill, most first. */
    xp: SkillXp[];
    totalXp: number;
    gp: number;
    /** How many of the player's supplies the plan uses at least some of. */
    suppliesUsed: number;
    /** Supplies the plan doesn't touch. */
    unused: PlannerIngredient[];
    /** Items the plan uses or makes that have no price, so count as 0 gp. */
    unpriced: number[];
};
