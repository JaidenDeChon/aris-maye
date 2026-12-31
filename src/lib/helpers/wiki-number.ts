/** Drops the commas the wiki groups digits with: "35,000" is "35000". */
export const withoutCommas = (text: string) => text.replaceAll(',', '');

/** Reads text that is one number, "2,000" or "19.5", or gives undefined when it's anything else. */
export function parseWikiNumber(text: string | number | undefined): number | undefined {
    const digits = withoutCommas(String(text ?? '')).trim();
    return digits && Number.isFinite(Number(digits)) ? Number(digits) : undefined;
}

/** Reads the first number in a text, such as the 90 in "90 (b)", or gives undefined when it has none. */
export function firstWikiNumber(text: string): number | undefined {
    const match = withoutCommas(text).match(/\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : undefined;
}
