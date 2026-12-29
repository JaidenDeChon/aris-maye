/**
 * Checks the rules in docs/development/accessibility.md that can be read straight from the source.
 * It reads the .svelte files as text, so it needs no browser. Each rule names its section of the
 * standard; when a test fails, fix the markup rather than widening the rule, and if a real exception
 * is needed, add it to that rule's allowlist with the reason.
 */
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(import.meta.dir, '..');
const ROOT = join(SRC, '..');

function svelteFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return svelteFiles(path);
        return name.endsWith('.svelte') ? [path] : [];
    });
}

const files = svelteFiles(SRC).map((path) => ({
    path: relative(ROOT, path),
    // Comments can quote markup ("a link inside a button"), so they're left out of every check.
    source: readFileSync(path, 'utf8').replace(/<!--[\s\S]*?-->/g, ''),
}));

/** Every opening tag of the given names, with its attributes, across line breaks. */
function openingTags(source: string, names: string): string[] {
    return source.match(new RegExp(`<(?:${names})(?=[\\s/>])[^>]*>`, 'g')) ?? [];
}

/** `path: snippet` for each match, so a failure says where to look. */
function find(check: (source: string) => string[]): string[] {
    return files.flatMap(({ path, source }) => check(source).map((hit) => `${path}: ${hit.replace(/\s+/g, ' ')}`));
}

describe('accessibility standard', () => {
    it('Page structure: the layout has the one main landmark and a skip link to it', () => {
        const mains = find((source) => openingTags(source, 'main'));
        expect(mains).toHaveLength(1);
        expect(mains[0]).toContain('src/routes/+layout.svelte');
        expect(mains[0]).toContain('id="main-content"');

        const layout = files.find(({ path }) => path === 'src/routes/+layout.svelte')!.source;
        expect(layout).toContain('href="#main-content"');
        expect(layout).toContain('Skip to main content');
    });

    it('Page structure: the page language is set', () => {
        expect(readFileSync(join(SRC, 'app.html'), 'utf8')).toContain('<html lang="en">');
    });

    it('Interactive elements: no click handlers on elements that are not controls', () => {
        // A click handler belongs on a button or link. Key handlers are fine on an element that has
        // taken on a widget role (the 3D viewer's slider, the enlarged view's dialog).
        expect(
            find((source) =>
                openingTags(source, 'div|span|li|tr|td|img|p|section|article|header|footer').filter(
                    (tag) =>
                        /\bonclick=/.test(tag) || (/\bon(keydown|keyup|keypress)=/.test(tag) && !/\brole=/.test(tag)),
                ),
            ),
        ).toEqual([]);
    });

    it('Keyboard and focus: no positive tabindex', () => {
        expect(find((source) => source.match(/tabindex=["{]?\s*[1-9]/g) ?? [])).toEqual([]);
    });

    it('Keyboard and focus: an element that drops its outline puts a focus style in its place', () => {
        // Elements that never take keyboard focus themselves, or whose focus the primitive shows
        // another way, with the reason.
        const allowed = [
            // Command items are highlighted with aria-selected while focus stays in the search box.
            'src/lib/components/ui/command/command-item.svelte',
            'src/lib/components/ui/command/command-link-item.svelte',
            // The search box is the only field in the search dialog and opens focused; its caret marks
            // focus. Known gap: a visible focus style is listed in the standard's open items.
            'src/lib/components/ui/command/command-input.svelte',
            // Menu items show focus with a highlighted background (bg-accent) from bits-ui's data-highlighted.
            'src/lib/components/ui/dropdown-menu/',
            'src/lib/components/ui/menubar/',
            'src/lib/components/ui/select/select-item.svelte',
            // Popover and menu panels take focus only to hand it to their first control.
            'src/lib/components/ui/dropdown-menu/dropdown-menu-content.svelte',
            'src/lib/components/ui/popover/popover-content.svelte',
            'src/lib/components/ui/select/select-content.svelte',
            'src/lib/components/ui/menubar/menubar-content.svelte',
        ];
        const missing = files
            .filter(({ path }) => !allowed.some((prefix) => path.startsWith(prefix)))
            .flatMap(({ path, source }) =>
                (source.match(/(?:class=|cn\()[^>]*?(?<![\w:-])outline-(?:none|hidden)[^>]*/g) ?? [])
                    // tabindex="-1" targets (the main landmark) get focus from script, never from Tab.
                    .filter((hit) => !hit.includes('tabindex="-1"'))
                    .filter(
                        (hit) =>
                            !/focus(-visible)?:(ring|outline|bg|border|underline)|focus-within:|has-(?:\[:)?focus/.test(
                                hit,
                            ),
                    )
                    .map((hit) => `${path}: ${hit.slice(0, 120)}`),
            );
        expect(missing).toEqual([]);
    });

    it('Images: every img has an alt attribute (alt="" when decorative)', () => {
        expect(
            find((source) => openingTags(source, 'img').filter((tag) => !/\salt(=|\s|\/?>)|\{alt\}/.test(tag))),
        ).toEqual([]);
    });

    it('Links: a link that opens a new tab says so and drops the opener', () => {
        const problems = files.flatMap(({ path, source }) =>
            (source.match(/<a\s[^>]*target="_blank"[^>]*>[\s\S]*?<\/a>/g) ?? [])
                .filter((link) => !/opens in a new tab/i.test(link) || !/rel="[^"]*noopener/.test(link))
                .map((link) => `${path}: ${link.slice(0, 120).replace(/\s+/g, ' ')}`),
        );
        expect(problems).toEqual([]);
    });

    it('Motion: looping animations only run when motion is allowed', () => {
        expect(
            find((source) => source.match(/(?<![\w:-])animate-(spin|pulse|ping|bounce|text-slide-\d)(?![\w-])/g) ?? []),
        ).toEqual([]);
    });

    it('Dialogs: every dialog, sheet and drawer has a title', () => {
        const kinds = ['Dialog', 'AlertDialog', 'Sheet', 'Drawer'];
        const untitled = files.flatMap(({ path, source }) =>
            kinds
                .filter((kind) => source.includes(`<${kind}.Content`) && !source.includes(`<${kind}.Title`))
                .map((kind) => `${path}: ${kind}.Content without ${kind}.Title`),
        );
        expect(untitled).toEqual([]);
    });

    it('Tables: raw header cells say what they head', () => {
        expect(
            find((source) => openingTags(source, 'th').filter((tag) => !/\bscope=|\{\.\.\.restProps\}/.test(tag))),
        ).toEqual([]);
    });

    it('Names: a Select trigger says what it is, by a label or an aria-label', () => {
        // The trigger has the combobox role, and a combobox takes no name from the text inside it.
        expect(
            find((source) =>
                openingTags(source, 'Select\\.Trigger').filter((tag) => !/\s(?:id|aria-label)=/.test(tag)),
            ),
        ).toEqual([]);
    });

    it('Menus: a dropdown menu holds menu items, not plain buttons or links', () => {
        const problems = files.flatMap(({ path, source }) =>
            (source.match(/<DropdownMenu\.Content[\s\S]*?<\/DropdownMenu\.Content>/g) ?? [])
                .filter((content) => /<(Button|button|a)[\s>]/.test(content))
                .map(
                    () =>
                        `${path}: DropdownMenu.Content holds a Button, button or link; use DropdownMenu.Item or a Popover`,
                ),
        );
        expect(problems).toEqual([]);
    });
});
