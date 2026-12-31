/**
 * Works out how many of an item a scraped wiki recipe makes, for the recipe importer.
 *
 * The wiki names what a recipe really makes, and that isn't always the item being imported. Every
 * dose of a potion shares one page, whose recipe makes the 3-dose potion, so the other doses count
 * as the share of one that 3 doses fill.
 */
import { parseDoses } from '#lib/helpers/recipe-output.ts';
import { nameKey } from '#lib/helpers/wiki-ingredient-names.ts';
import type { GameItemCreationSpecs } from '#lib/models/osrsbox-db-item.ts';

/** One thing a recipe makes, as the wiki lists it. */
export type WikiOutput = { name: string; quantity: number };

/** The skill whose items can be poured from one bottle to another. Charges on jewellery can't. */
const DECANTABLE_SKILL = 'herblore';

/**
 * How the wiki names a potion's versions, such as "3 dose". The apothecary makes some potions for a
 * fee, which gives no Herblore XP to know them by.
 */
const DOSE_VERSION = /^\d+ dose$/i;

const sameName = (a: string, b: string) => nameKey(a) === nameKey(b);

/** Whether an item's doses can be poured from one vial to another. */
const canDecant = (skills: string[], wikiVersion?: string | null) =>
    DOSE_VERSION.test(wikiVersion ?? '') || skills.some((skill) => sameName(skill, DECANTABLE_SKILL));

/**
 * Whether a recipe makes another dose of the same potion as an item.
 * @param item - The item's names, and which version of its wiki page it is.
 * @param recipe - What the recipe makes, and the levels it needs.
 */
export function makesAnotherDose(
    { names, wikiVersion }: { names: string[]; wikiVersion?: string | null },
    { makes, levels }: { makes: string[]; levels: { skillName: string }[] },
): boolean {
    const skills = levels.map(({ skillName }) => skillName);
    if (!canDecant(skills, wikiVersion)) return false;
    const potions = names.map((name) => parseDoses(name)?.potion).filter((potion) => potion !== undefined);
    return makes.some((name) => potions.includes(parseDoses(name)?.potion ?? ''));
}

/**
 * How many of an item one go at a wiki recipe makes, or undefined when the wiki doesn't say.
 * @param itemNames - The item's in-game name, and its wiki name when that differs.
 * @param outputs - What the recipe makes.
 * @param xpSkills - The skills it gives XP in.
 * @param wikiVersion - Which version of its wiki page the item is, on a page with several.
 */
export function resolveOutputAmount(
    itemNames: string[],
    outputs: WikiOutput[],
    xpSkills: string[],
    wikiVersion?: string | null,
): number | undefined {
    const named = outputs.find((output) => itemNames.some((name) => sameName(name, output.name)));
    if (named) return named.quantity;

    if (canDecant(xpSkills, wikiVersion)) {
        const wanted = itemNames.map(parseDoses).find((doses) => doses !== null);
        for (const output of outputs) {
            const made = parseDoses(output.name);
            if (wanted && made?.potion === wanted.potion) return (output.quantity * made.doses) / wanted.doses;
        }
    }

    // A lone output under another name is still this item: the wiki has renamed it, or it's a
    // charged version of it.
    return outputs.length === 1 ? outputs[0].quantity : undefined;
}

/** Everything about a recipe but what it makes, to tell whether two are the same one. */
export function recipeSignature(spec: GameItemCreationSpecs): string {
    return JSON.stringify([
        (spec.experienceGranted ?? []).map((xp) => `${xp.skillName}:${xp.experienceAmount}`).sort(),
        (spec.ingredients ?? [])
            .map((ing) => `${String(ing.item)}:${ing.amount}:${ing.consumedDuringCreation !== false}`)
            .sort(),
    ]);
}

const levelsKey = ({ requiredSkills }: GameItemCreationSpecs) =>
    (requiredSkills ?? [])
        .map(({ skillName, skillLevel }) => `${nameKey(skillName)}:${skillLevel}`)
        .sort()
        .join();

const xpKey = ({ experienceGranted }: GameItemCreationSpecs) =>
    (experienceGranted ?? [])
        .map(({ skillName, experienceAmount }) => `${nameKey(skillName)}:${experienceAmount}`)
        .sort()
        .join();

/**
 * Whether a recipe needs the levels of another one and takes the same ingredients, perhaps with some left
 * out. Recipes used to be stored without the ingredients whose names weren't found.
 */
export function takesPartOfRecipe(part: GameItemCreationSpecs, whole: GameItemCreationSpecs): boolean {
    if (levelsKey(part) !== levelsKey(whole)) return false;
    return (part.ingredients ?? []).every((ingredient) =>
        (whole.ingredients ?? []).some(
            (other) =>
                String(other.item) === String(ingredient.item) &&
                other.amount === ingredient.amount &&
                (other.consumedDuringCreation !== false) === (ingredient.consumedDuringCreation !== false),
        ),
    );
}

/** Whether a recipe is another one, perhaps with some ingredients left out. */
export function isPartOfRecipe(part: GameItemCreationSpecs, whole: GameItemCreationSpecs): boolean {
    return xpKey(part) === xpKey(whole) && takesPartOfRecipe(part, whole);
}

/**
 * Finds the output amount of each stored recipe among freshly scraped ones, so amounts can be added
 * without rewriting the recipes.
 *
 * A stored recipe that matches none exactly, because an ingredient link was repaired since, still
 * gets an amount when every scraped recipe agrees on it.
 * @returns One amount for each stored recipe, undefined where it can't be told.
 */
export function matchOutputAmounts(
    stored: GameItemCreationSpecs[],
    scraped: GameItemCreationSpecs[],
): (number | undefined)[] {
    const bySignature = new Map(scraped.map((spec) => [recipeSignature(spec), spec.outputAmount]));
    const amounts = new Set(scraped.map((spec) => spec.outputAmount));
    const agreed = amounts.size === 1 ? scraped[0].outputAmount : undefined;
    return stored.map((spec) => bySignature.get(recipeSignature(spec)) ?? agreed);
}
