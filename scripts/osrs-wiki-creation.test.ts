import { describe, expect, it } from 'bun:test';
import { parseCreationSectionToMethods } from './osrs-wiki-creation';

const row = (name: string, quantity: string, note = '') =>
    `<tr><td><a href="/w/x" title="${name}"><img src="x.png" /></a></td><td><a href="/w/x">${name}</a>${note}</td><td>${quantity}</td><td>1</td></tr>`;

/** A recipe as the wiki lays one out: what goes in, a total, then what comes out. */
function recipe(inputs: string[], output: string, xp = '19.5'): string {
    return `<div class="recipe-table">
        <table><caption>Requirements</caption><tbody>
            <tr><th>Skill</th><th>Level</th><th>XP</th></tr>
            <tr><td><span data-skill="Fletching">Fletching</span></td><td>1</td><td>${xp}</td></tr>
        </tbody></table>
        <table><caption>Materials</caption><tbody>
            <tr><th colspan="2">Item</th><th>Quantity</th><th>Cost</th></tr>
            ${inputs.join('')}
            <tr><th colspan="3">Total cost</th><td>240</td></tr>
            ${output}
            <tr><th colspan="3">Profit</th><td>−180</td></tr>
        </tbody></table>
    </div>`;
}

const products = (page: string, html: string) =>
    parseCreationSectionToMethods(page, html)[0].products.map(({ item, quantity }) => [item.name, quantity]);

describe('parseCreationSectionToMethods', () => {
    it('reads how many a recipe makes', () => {
        const html = recipe([row('Headless arrow', '15'), row('Bronze arrowtips', '15')], row('Bronze arrow', '15'));
        expect(products('Bronze arrow', html)).toEqual([['Bronze arrow', 15]]);
        expect(parseCreationSectionToMethods('Bronze arrow', html)[0].materials.map((m) => m.quantity)).toEqual([
            15, 15,
        ]);
    });

    it('names the dose a potion recipe makes, without its footnote', () => {
        const note = '<sup class="reference"><a href="#cite_note-1">[r 1]</a></sup>';
        const html = recipe([row('Ranarr potion (unf)', '1')], row('Prayer potion(3)', '1', note));
        expect(products('Prayer potion', html)).toEqual([['Prayer potion(3)', 1]]);
    });

    it.each([
        ['19.5', 19.5],
        ['2,000', 2000],
        ['1,234,567.5', 1234567.5],
        ['Varies', undefined],
    ])('reads %p XP as %p', (cell, xp) => {
        const html = recipe([row('Log', '1')], row('Thing', '1'), cell);
        expect(parseCreationSectionToMethods('Thing', html)[0].requirements[0]).toMatchObject({ level: 1, xp });
    });

    it.each([
        ['1,000', 1000],
        ['15<sup>[d 1]</sup>', 15],
        ['1–3', 2],
        ['0.5', 0.5],
        ['', 1],
    ])('reads the quantity %p as %p', (cell, quantity) => {
        expect(products('Thing', recipe([row('Log', '1')], row('Thing', cell)))).toEqual([['Thing', quantity]]);
    });
});
