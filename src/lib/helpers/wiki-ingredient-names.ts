/** Folds a name for comparing: the wiki and our data can differ in case and in spaces around it. */
export const nameKey = (name: string) => name.trim().toLowerCase();

/** An ingredient's name without the section its link points at: "Incomplete stew#Potato" is "Incomplete stew". */
export const withoutSection = (name: string) => name.split('#', 1)[0].trim();

function shouldIgnoreIngredientName(name: string): boolean {
    return nameKey(name) === 'string jewellery';
}

/**
 * The item names a wiki ingredient could be stored under, likeliest first.
 * @param rawName - The ingredient as the wiki writes it.
 * @returns The names to look for, and whether it isn't an item at all and should be left out.
 */
export function buildIngredientLookupCandidates(rawName: string): { candidates: string[]; ignore: boolean } {
    const trimmed = rawName.trim();
    const lower = trimmed.toLowerCase();
    const candidates: string[] = [];

    // Default ambiguous "Axe" to a bronze axe but keep the raw name as a fallback.
    if (lower === 'axe') {
        candidates.push('Bronze axe');
    }

    // Pendant of Ates (inert) should map to Pendant of ates
    if (lower.startsWith('pendant of ates')) {
        candidates.push('Pendant of ates');
    }

    // "___ tribal mask" -> "Tribal mask (___)"
    const tribalMatch = trimmed.match(/^(.*)\s+tribal mask$/i);
    if (tribalMatch) {
        const descriptor = tribalMatch[1]?.trim();
        if (descriptor) {
            const displayDescriptor = descriptor.charAt(0).toUpperCase() + descriptor.slice(1);
            candidates.push(`Tribal mask (${descriptor})`);
            candidates.push(`Tribal mask (${displayDescriptor})`);
        }
    }

    candidates.push(trimmed);

    // Some wiki ingredient strings include explanatory parentheses that aren't part of the in-game name.
    if (lower.startsWith('herb tea mix')) {
        candidates.push('Herb tea mix');
    }

    const parentheticalMatch = trimmed.match(/^(.*)\s+\([^)]+\)$/);
    if (parentheticalMatch) {
        const base = parentheticalMatch[1]?.trim();
        if (base) candidates.push(base);
    }

    const deduped: string[] = [];
    for (const c of candidates) {
        if (!deduped.includes(c)) deduped.push(c);
    }

    return {
        candidates: deduped,
        ignore: shouldIgnoreIngredientName(trimmed),
    };
}
