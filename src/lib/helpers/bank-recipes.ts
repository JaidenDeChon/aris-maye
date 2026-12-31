import { geSaleAfterTax } from '#lib/constants/ge-tax.ts';
import { FOUR_DOSE_POTIONS, MIXED_POTION_DOSES, RECIPE_BATCHES } from '#lib/constants/recipe-batches.ts';
import { canonicalSkill } from '#lib/constants/skill-aliases.ts';
import { isCurrencyItem, resolveIronmanUnitValue, type PricedItem } from '#lib/helpers/ingredient-price.ts';
import { hasEveryIngredient } from '#lib/helpers/recipe-completeness.ts';
import { bestShopSale, type ShopBuyTerms } from '#lib/helpers/store-price.ts';
import type { BankRecipes, PlannerIngredient, PlannerItem, PlannerRecipe, SkillXp } from '#lib/models/bank-planner.ts';
import type { MissingIngredient } from '#lib/models/osrsbox-db-item.ts';

/** The slice of an item document the planner reads. `_id` is what recipes name their ingredients by. */
export type PlannerDoc = PricedItem & {
    _id: unknown;
    id: number;
    name: string;
    stackable?: boolean | null;
    highalch?: number | null;
    storePrices?: ShopBuyTerms[] | null;
    creationSpecs?: PlannerSpec[] | null;
};

export type PlannerSpec = {
    requiredSkills?: { skillName?: string; skillLevel?: number }[] | null;
    experienceGranted?: { skillName?: string; experienceAmount?: number }[] | null;
    ingredients?: { item: unknown; amount?: number | null; consumedDuringCreation?: boolean | null }[] | null;
    missingIngredients?: MissingIngredient[];
};

/** How item values are worked out: from the Grand Exchange, or an Ironman's way from alchs and shops. */
export type Valuation = { ironman: false } | { ironman: true; natureRunePrice: number };

/**
 * What the player gets for one of an item they no longer want: its GE price after tax or, for an
 * Ironman, whichever pays more of alching it and the best shop.
 *
 * Supplies and finished items are both valued this way, so an item made in one step and used in the
 * next cancels out. It differs from the calculators, which charge the full buy price for materials,
 * because these are already in the bank.
 */
export function saleValue(item: PlannerDoc, valuation: Valuation): number | null {
    if (isCurrencyItem(item.name)) return item.cost ?? null;
    if (!valuation.ironman) return geSaleAfterTax(item.highPrice ?? item.lowPrice, item.id);

    const offers = [resolveIronmanUnitValue(item, valuation.natureRunePrice), bestShopSale(item.storePrices)];
    const known = offers.filter((offer): offer is number => offer !== null);
    return known.length ? Math.max(...known) : null;
}

/** What a recipe uses up. Tools and moulds stay with the player, so they're left out. */
export function consumedIngredients(spec: PlannerSpec): { item: string; amount: number }[] {
    return (spec.ingredients ?? [])
        .filter((ingredient) => ingredient.consumedDuringCreation !== false)
        .map((ingredient) => ({ item: String(ingredient.item), amount: ingredient.amount ?? 1 }))
        .filter((ingredient) => ingredient.amount > 0);
}

function xpGranted(spec: PlannerSpec): SkillXp[] {
    return (spec.experienceGranted ?? [])
        .map((xp) => ({ skill: canonicalSkill(xp.skillName), amount: xp.experienceAmount ?? 0 }))
        .filter((xp) => xp.skill && xp.amount > 0);
}

/**
 * How many items one go at a recipe makes.
 *
 * Besides the listed batches, a stackable item made from equal piles comes out as a pile of the
 * same size: 15 headless arrows and 15 arrowtips make 15 arrows.
 */
export function itemsMade(item: Pick<PlannerDoc, 'name' | 'stackable'>, spec: PlannerSpec): number {
    const amounts = consumedIngredients(spec).map((ingredient) => ingredient.amount);
    if (!amounts.length) return 1;
    const smallest = Math.min(...amounts);

    const batch = RECIPE_BATCHES.find(({ name }) => name.test(item.name));
    if (batch) {
        const xp = xpGranted(spec).reduce((sum, { amount }) => sum + amount, 0);
        return Math.max(1, Math.round(batch.amount * smallest * (batch.perXp ? xp / batch.perXp : 1)));
    }

    const equalPiles = amounts.length > 1 && smallest === Math.max(...amounts);
    return item.stackable && equalPiles ? smallest : 1;
}

/**
 * Whether a recipe lost one of its ingredients when it was imported.
 *
 * Headless arrows list a recipe for each colour of feather, and then one with no feathers at all,
 * which would turn shafts into arrows for nothing. The sign is several fuller versions of the same
 * recipe that each fill the gap with something different. A single fuller version isn't enough: that
 * can be a real alternative, such as using a staff in place of runes.
 */
export function isMissingIngredient(spec: PlannerSpec, siblings: PlannerSpec[]): boolean {
    const sameResult = JSON.stringify([spec.requiredSkills ?? [], spec.experienceGranted ?? []]);
    const own = new Set(consumedIngredients(spec).map(({ item }) => item));
    const gaps = new Set<string>();
    for (const sibling of siblings) {
        if (JSON.stringify([sibling.requiredSkills ?? [], sibling.experienceGranted ?? []]) !== sameResult) continue;
        const theirs = new Set(consumedIngredients(sibling).map(({ item }) => item));
        if (![...own].every((item) => theirs.has(item))) continue;
        const extra = [...theirs].filter((item) => !own.has(item));
        if (extra.length) gaps.add(extra.sort().join());
    }
    return gaps.size > 1;
}

/** Splits "Prayer potion(3)" into its name and 3, or null for an item that doesn't come in doses. */
function parseDoses(name: string): { potion: string; doses: number } | null {
    const match = name.match(/^(.+?) ?\((\d)\)$/);
    return match && { potion: match[1], doses: Number(match[2]) };
}

/**
 * Whether a potion recipe makes a different number of doses than this item has.
 *
 * Recipe data gives every dose of a potion the same recipe, so a plan would pick whichever sells
 * for most and never the 3 doses that mixing really makes. Potions made from other potions, like
 * super combats, keep the doses of what went in.
 */
export function isWrongDose(
    doc: Pick<PlannerDoc, 'name'>,
    spec: PlannerSpec,
    nameOf: (ref: string) => string | undefined,
): boolean {
    const made = parseDoses(doc.name);
    if (!made || !xpGranted(spec).some(({ skill }) => skill === 'herblore')) return false;

    const poured = consumedIngredients(spec)
        .map(({ item }) => parseDoses(nameOf(item) ?? '')?.doses)
        .filter((doses) => doses !== undefined);
    if (poured.length) return made.doses !== Math.max(...poured);
    return made.doses !== (FOUR_DOSE_POTIONS.name.test(made.potion) ? FOUR_DOSE_POTIONS.doses : MIXED_POTION_DOSES);
}

function toRecipe(doc: PlannerDoc, spec: PlannerSpec, index: number, byRef: Map<string, PlannerDoc>) {
    let fee = 0;
    const amounts = new Map<number, number>();
    for (const { item, amount } of consumedIngredients(spec)) {
        const ingredient = byRef.get(item);
        if (!ingredient) return null;
        if (isCurrencyItem(ingredient.name)) fee += amount * (ingredient.cost ?? 1);
        else amounts.set(ingredient.id, (amounts.get(ingredient.id) ?? 0) + amount);
    }
    if (!amounts.size || amounts.has(doc.id)) return null;

    const recipe: PlannerRecipe = {
        key: `${doc.id}:${index}`,
        makes: doc.id,
        amount: itemsMade(doc, spec),
        ingredients: Array.from(amounts, ([id, amount]): PlannerIngredient => ({ id, amount })),
        fee,
        levels: (spec.requiredSkills ?? []).map((requirement) => ({
            skill: canonicalSkill(requirement.skillName),
            level: requirement.skillLevel ?? 1,
        })),
        xp: xpGranted(spec),
    };
    return recipe;
}

/**
 * Turns item documents into the planner's items and recipes. A recipe is kept only when every
 * ingredient it uses up is among the documents.
 */
export function toBankRecipes(docs: PlannerDoc[], valuation: Valuation): BankRecipes {
    const byRef = new Map(docs.map((doc) => [String(doc._id), doc]));
    const nameOf = (ref: string) => byRef.get(ref)?.name;
    const recipes = docs.flatMap((doc) => {
        const specs = doc.creationSpecs ?? [];
        const isFaulty = (spec: PlannerSpec) =>
            !hasEveryIngredient(spec) || isMissingIngredient(spec, specs) || isWrongDose(doc, spec, nameOf);
        return specs
            .map((spec, index) => (isFaulty(spec) ? null : toRecipe(doc, spec, index, byRef)))
            .filter((recipe): recipe is PlannerRecipe => recipe !== null);
    });
    const items = docs.map((doc): PlannerItem => ({ id: doc.id, name: doc.name, value: saleValue(doc, valuation) }));
    return { items, recipes };
}
