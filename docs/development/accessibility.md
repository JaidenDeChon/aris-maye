# Accessibility standard

Django targets **WCAG 2.2 Level AA**. This document is the house version of that target: it says how this
codebase meets each part, so new code can follow the same patterns and PR audits can check against them.

- **Who it's for:** anyone changing UI in `src/`, and the PR audit (`/pr-audits:accessibility-audit`), which
  reads this file first.
- **What it doesn't cover:** visual design. Where AA constrains looks (contrast, focus visibility, target
  size, motion) the rule is here; everything else is the design system's call.
- **Enforced by a test:** rules marked **[test]** are checked by `src/lib/accessibility-standard.test.ts`
  (part of `bun test`). The test reads the `.svelte` source as text, so it needs no browser. If it fails, fix
  the markup; if a real exception is needed, add it to that rule's allowlist in the test with the reason.

Each rule names the WCAG 2.2 success criterion (SC) it serves.

---

## 1. UI system

The UI is **shadcn-svelte on bits-ui** (`src/lib/components/ui`), with Tailwind 3 and lucide icons. The
bits-ui primitives bring their own roles, focus trapping, Escape handling and arrow keys. Use them rather
than building a widget by hand:

| Need                                                | Use                                                                           |
| --------------------------------------------------- | ----------------------------------------------------------------------------- |
| Modal                                               | `Dialog`, `AlertDialog` (confirming something destructive), `Sheet`, `Drawer` |
| A panel of ordinary buttons or fields that pops out | `Popover` (`$lib/components/ui/popover`)                                      |
| A list of actions                                   | `DropdownMenu` with `DropdownMenu.Item`s only                                 |
| Pick one from a list                                | `Select`, or `RadioGroup` / `ToggleGroup` when all options show at once       |
| On/off                                              | `Switch`, `Toggle`                                                            |
| Sections in the same place                          | `Tabs`, `Accordion`                                                           |
| Search with suggestions                             | `Command`                                                                     |
| Hint on hover and focus                             | `Tooltip` (never the only place information lives)                            |
| Status message                                      | `toast` from `svelte-sonner`                                                  |

Rules:

- **Menus hold menu items only** **[test]**. bits-ui menus move with arrow keys between `DropdownMenu.Item`s
  and close on Tab, so a plain `Button` inside `DropdownMenu.Content` can't be reached from the keyboard. For a
  panel of mixed controls (the character switcher), use `Popover`. (SC 2.1.1)
- **Every `Dialog`, `AlertDialog`, `Sheet` and `Drawer` has a `.Title`** **[test]**, visible or
  `class="sr-only"`, and a `.Description` when the title alone doesn't say what the dialog is for. (SC 4.1.2)
- **A hand-built widget follows its ARIA Authoring Practices pattern** when no primitive fits (the dressing
  room's tab lists and body picker, the outfit-name combobox): the right roles and states, a roving
  `tabindex`, arrow keys plus Home and End, Escape to close. Prefer the primitive when switching is a small
  change. (SC 2.1.1, 4.1.2)
- If you change a primitive in `ui/`, keep what it does for accessibility. Changes already made here: the
  table head defaults to `scope="col"`, `Skeleton` only pulses when motion is allowed, the sidebar inset is a
  `div` (the layout owns the one `main`), the sidebar trigger reports `aria-expanded`, and the phone sidebar
  sheet has a hidden title.

## 2. Page structure

- **Language:** `<html lang="en">` in `src/app.html` **[test]**. (SC 3.1.1)
- **Landmarks:** the root layout renders the header (`<header>`), the sidebar (`<nav aria-label="Main">`),
  the page in the one `<main id="main-content">` **[test]**, and the footer (`<footer>` with
  `<nav aria-label="Site">`). Pages never render their own `main`. A second `nav` needs its own
  `aria-label`. (SC 1.3.1, 2.4.1)
- **Skip link:** the first focusable element is "Skip to main content", hidden until focused, pointing at
  `#main-content` **[test]**. `main` has `tabindex="-1"` so focus lands on it. (SC 2.4.1)
- **Page titles:** every page renders `SeoHead` with a unique, descriptive title ending in "· Django". The
  error page sets one too. (SC 2.4.2)
- **One `h1` per page**, from `PageTitle` (or the homepage hero). While a page loads, keep an `h1` in
  place (`sr-only` if the visible one isn't ready). (SC 1.3.1, 2.4.6)
- **Heading order:** sections are `h2`, subsections `h3`, with no skipped levels going down. Size comes from
  classes, never from picking a heading level. `Card.Title` and section components take the level that fits
  where they're used. When a layout hides a section's heading (the homepage's phone tabs), keep it as
  `sr-only`. (SC 1.3.1)
- **Focus on navigation:** SvelteKit moves focus to the top and announces the new page title after each
  client-side navigation. Don't override that.

## 3. Interactive elements and names

- **Native elements:** actions are `<button>` (or the `Button` primitive), navigation is `<a href>`. No
  `onclick` on `div`, `span`, `li`, `tr`, `td`, `img`, `p` or similar **[test]**. Key handlers on a
  non-control are only allowed when it has taken a widget `role` (the 3D viewer's `role="slider"`). Never
  nest one control inside another: a link inside a `Tooltip.Trigger` button, or a `role="button"` inside a
  `Command.LinkItem`. Render the link as the trigger with the `child` snippet instead. (SC 2.1.1, 4.1.2)
- **Icon-only controls** have a name: `<span class="sr-only">` inside or `aria-label` on the control. If a
  tooltip shows text, the name matches it. (SC 4.1.2)
- **Name the thing acted on** when the same control repeats: "Favorite Rune platebody", "Remove Zezima",
  "Edit character Zezima", not three identical "Remove" buttons. (SC 2.4.6)
- **Label in name:** an `aria-label` contains the control's visible text, starting with it where possible
  ("Search items" for a button showing "Search..."; "Django home" for the "Django" logo link). Never put an
  `aria-label` on a field or switch that already has a visible `<Label for>`: the label names it. (SC 2.5.3)
- **State is exposed, not only drawn:**
    - toggle buttons: `aria-pressed` (Favorite keeps one name and reports pressed; prefer that over swapping
      the name);
    - disclosure buttons: `aria-expanded` and `aria-controls`;
    - the current page in navigation: `aria-current="page"` (the sidebar's dot is decoration);
    - the current item in a set (active character, current pagination page): `aria-current="true"` /
      `"page"`;
    - tabs and options: `aria-selected`. (SC 4.1.2, 1.3.1)
- **A `Select` trigger that shows only its value** gets `aria-label="Sort: Highest profit"` (label, then the
  visible value). (SC 4.1.2, 2.5.3)
- **`title` is not a name or a description.** It never reaches keyboard or touch users. Put the same text
  in `sr-only` text or `aria-describedby` (the Ironman toggle's note, account-type badges). (SC 1.3.1)

## 4. Images, icons and graphics

- **Every `<img>` has an `alt`** **[test]**. (SC 1.1.1)
    - Meaningful image: say what it shows or does.
    - Image beside the same text (an item icon next to the item's name, a skill icon next to "Mining", the
      avatar next to a name), or decoration: `alt=""`. This includes `Avatar.Image`, and hide the avatar's
      fallback initials with `aria-hidden="true"`.
- **lucide icons don't hide themselves.** Add `aria-hidden="true"` to every decorative icon. An icon that
  is the only content of a control still gets `aria-hidden`; the control's `sr-only` text or `aria-label` is
  the name.
- **Simple Icons** (`@icons-pack/svelte-simple-icons`) draw a `<title>` and don't take `aria-hidden`; wrap
  them: `<span aria-hidden="true" class="inline-flex"><SiGithub /></span>`.
- **An icon that carries meaning on its own** (members-only, a status) needs a text alternative: `sr-only`
  text beside it, or `role="img"` with `aria-label` on a wrapper.
- **Decorative glyphs** in text ("→", "•", "×") get `aria-hidden="true"`; screen readers read them out.
- **Canvas, WebGL and charts** have a text alternative:
    - the recipe tree (ECharts) has `role="img"` and a generated summary, and the cost table beside it lists
      every ingredient as a link;
    - the 3D outfit viewer is a `role="slider"` with a generated sentence of what's worn, tied by
      `aria-describedby`;
    - new charts follow the same pattern: `role="img"` plus a summary, and the data reachable as text or a
      table nearby. (SC 1.1.1)

## 5. Lists and tables

- **Lists of things are lists:** `ul`/`ol` with `li` (ranked lists are `ol`). Tailwind removes list styling;
  add `role="list"` where VoiceOver must announce the count. When turning a grid of rows into a list, put
  `min-w-0` on the `li` and `h-full` on its child so the layout doesn't move. Label/value pairs use
  `dl`/`dt`/`dd` where practical. (SC 1.3.1)
- **Data tables** use the `Table` primitive. Column headers are `Table.Head` (`scope="col"` by default); a
  row's label cell is `Table.Head scope="row"`. Raw `<th>` elements need `scope` **[test]**. Every table has
  a name: `Table.Caption` (often `sr-only`) or `aria-label`. (SC 1.3.1)
- **Symbol headers** ("#", "Qty") get an `sr-only` word ("Rank", "Quantity") with the symbol `aria-hidden`.
- **Sorting:** the sorted column's `th` has `aria-sort`. A header that sorts on click is a `button` inside
  the `th`. (SC 1.3.1)
- **Wide tables** scroll sideways inside their own box (data tables are exempt from reflow, SC 1.4.10). The
  box takes keyboard focus while it overflows: `tabindex="0"`, `role="region"` and an `aria-label` from the
  table's caption, with a focus ring. `GuideTable` does this; reuse it. (SC 2.1.1)

## 6. Forms

- **Every field has a programmatic label:** `<Label for={id}>`, or `aria-label` when there is no visible
  label. A placeholder is never the label. (SC 1.3.1, 3.3.2)
- **Hints, units and ranges** are tied with `aria-describedby` (the calculators' "1–99" ranges, the account
  type's description). When a field's meaning depends on a mode (level or XP), the mode is part of its name.
- **Required fields** carry `required`; a visual "\*" or "(optional)" is in the label text. (SC 3.3.2)
- **Errors** appear next to the field, are tied by `aria-describedby`, set `aria-invalid="true"`, and form-
  level errors use `role="alert"` (the feedback dialog). A toast alone is not enough for a field error.
  (SC 3.3.1, 4.1.3)
- **`autocomplete`** on personal fields (`email`, `name`). (SC 1.3.5)
- **Visually hidden inputs** (the colour picker's `opacity-0` input) show focus on their visible wrapper, for
  example `has-[:focus-visible]:ring-2`. (SC 2.4.7)
- **Honeypot fields** are `aria-hidden` and `tabindex="-1"`.

## 7. Keyboard and focus

- **Everything works from the keyboard**, in a logical order. No positive `tabindex` **[test]**. (SC 2.1.1,
  2.4.3)
- **Focus is always visible.** An element that removes its outline (`outline-none`) adds a focus style in
  the same class list **[test]**: `focus-visible:ring-2 focus-visible:ring-ring` (with `ring-offset-2` where
  it sits on a filled surface). Use `ring-ring`, not `ring-primary`: yellow is 1.5:1 on white. A background
  change alone is not a focus indicator. Exceptions in the test's allowlist are elements that never take
  focus themselves (command and menu items highlighted by `aria-selected`/`data-highlighted`). (SC 2.4.7,
  1.4.11)
- **Focus isn't hidden** under the sticky header: `html` has `scroll-padding-top`. A full-screen overlay
  that isn't a `Dialog` (the dressing room's enlarged viewer) becomes `role="dialog" aria-modal="true"`,
  keeps Tab inside it and closes on Escape. (SC 2.4.11)
- **Focus never falls to the page top.** When the focused control disappears (a removed character, "Show
  all" that hides itself, the last page's Next button), move focus to the next sensible control. For paging
  buttons, prefer `aria-disabled="true"` over `disabled` so focus stays. (SC 2.4.3)
- **Dragging has a single-pointer alternative:** the 3D viewer has Turn left / Turn right buttons as well as
  drag and arrow keys. (SC 2.5.7)
- **Ids are unique.** A component rendered more than once on a page (per tab, row or card) builds its ids
  from `$props.id()`, never a fixed string. (SC 4.1.2)

## 8. Dynamic content and status

- **Status messages are announced** through a live region that is always in the page: render
  `<p class="sr-only" role="status">{message}</p>` once and change its text. A region that appears with its
  message isn't reliably read. Don't put `aria-busy` on an ancestor of that region, and don't put a live region
  inside a role whose children are flattened (`slider`, `button`). (SC 4.1.3)
- **What gets a status:** loading ("Loading…"), search and filter results ("12 results", "Page 2: showing 12
  of 340 items"), empty results, and failures (`role="alert"` for errors).
- **Skeletons** are `aria-hidden="true"`, with the status line saying what's loading.
- **Toasts** (`svelte-sonner`) are live regions already; use them for confirmations ("Character removed").
- **Live calculators** announce one short summary sentence after typing pauses (about 500 ms), only after the
  user changes something, never on page load and never the whole table.
- **Relative times** ("5 minutes ago") are `<time datetime>` with context ("Prices updated 5 minutes ago").

## 9. Motion

- **Looping animation only runs when motion is allowed:** `motion-safe:animate-pulse`,
  `motion-safe:animate-spin`, `motion-safe:animate-text-slide-*` **[test]**. (SC 2.3.3 is AAA; this is a house
  rule.)
- **Safety net:** `app.css` shortens CSS animations and transitions to nothing under
  `prefers-reduced-motion: reduce`. Don't rely on it for loops; use `motion-safe:` so they never start.
- **JavaScript motion** checks `matchMedia('(prefers-reduced-motion: reduce)')`: the 3D viewer starts paused,
  ECharts turns its animation off, view transitions only run under `no-preference`.
- **Anything that moves on its own for more than 5 seconds has a pause control** (SC 2.2.2): the 3D viewer's
  Pause/Play button. The homepage hero's rotating words show as a plain list instead when reduced motion is on
  (see section 13 for the rest).
- **No flashing** more than three times a second. (SC 2.3.1)

## 10. Colour and contrast

- **Text:** 4.5:1, or 3:1 for large text (24px, or 18.7px bold). **UI parts and focus rings:** 3:1 against
  what's next to them. (SC 1.4.3, 1.4.11)
- **Colour is never the only signal.** Profit and loss carry a sign or a word ("+45k", or `sr-only`
  "Earns"); selected states also change shape, text or an ARIA state; colour swatches have a text name.
  (SC 1.4.1)
- **Don't dim informative text with opacity** (`opacity-50`/`60`/`80`); it drops contrast below AA. Use
  `text-muted-foreground`, which passes.
- **Gain and loss colours go through the theme tokens** `text-positive` / `text-negative` (from the design
  standard, PR #53), never palette classes like `text-emerald-500`. Each token must pass on its own background
  in both modes; the `-500` shades fail on white.
- **Yellow (`text-primary`) is not a text colour in light mode** (1.5:1 on white). It's fine in dark mode
  (12.9:1) and as a background behind `text-primary-foreground` (9.5:1). Gold text in light mode uses the
  design standard's gold text role (yellow-700, 4.9:1 on white).

Token contrast, measured from `src/app.css`:

| Pair                                     | Light                             | Dark      |
| ---------------------------------------- | --------------------------------- | --------- |
| `foreground` on `background`             | 19.8:1                            | 18.9:1    |
| `muted-foreground` on `background`       | 4.8:1                             | 7.8:1     |
| `muted-foreground` on `muted`            | 4.4:1 (fails for small text)      | 6.0:1     |
| `primary` (yellow) text on `background`  | **1.5:1 (fails)**                 | 12.9:1    |
| `primary-foreground` on `primary`        | 9.5:1                             | 9.5:1     |
| `ring` on `background`                   | 19.8:1                            | 4.0:1     |
| `input`/`border` on `background`         | **1.3:1 (fails as a field edge)** | **1.3:1** |
| `emerald-500` / `rose-500` text on white | **2.5:1 / 3.7:1 (fail)**          | pass      |
| `emerald-700` / `red-600` text on white  | 5.5:1 / 4.8:1                     | n/a       |

Colours that come from data at runtime (item art, the dressing room's colour match) can't be checked here;
pair them with text.

## 11. Target size and layout

- **Targets are at least 24 by 24 CSS px**, or spaced so a 24px circle around each doesn't overlap another.
  Header and sidebar controls are 36–40px. Small inline pills (the cost table's Buy/Make) need padding or
  spacing to reach this. (SC 2.5.8)
- **Reflow:** pages work at 320px wide without sideways scrolling, except data tables in their own scroll box.
  The layout's `min-w-0` on the content column is what keeps wide tables from widening the page. (SC 1.4.10)
- **Text spacing and zoom:** sizes are in `rem`; don't fix heights on text containers. (SC 1.4.4, 1.4.12)

## 12. Content

- **Links that open a new tab** say so in `sr-only` text, "(opens in a new tab)", and have
  `rel="noopener noreferrer"` **[test]**.
- **Link text makes sense alone** or with its list item: "View source on GitHub", not "here". (SC 2.4.4)
- **Abbreviations** that matter get an `sr-only` expansion the first time in a component: "HCIM (Hardcore
  Ironman)", "Qty" → "Quantity". Short GP amounts ("1.2M") are left as is.
- **Destructive actions** that can't be undone (deleting a saved outfit or character) should confirm or offer
  undo. (SC 3.3.4 is about legal and financial data; this is a house rule.)

## 13. Open items

Known gaps at the time of writing. The PR audit shouldn't re-flag these on lines a PR doesn't touch; new
code shouldn't add more.

1. **Light-mode text colours fail contrast** (SC 1.4.3): yellow `text-primary` headings and logo (1.5:1),
   "Worn" labels and stat numbers; `emerald-500`/`rose-500`/`red-500` profit and change text (2.5–3.8:1);
   `yellow-600` on the About page (2.9:1); text dimmed with `opacity-*`. **Accepted, fixed by the design
   standard (PR #53)** through light-mode `--positive` / `--negative` (emerald-700, rose-700) and the `brand`
   gold text token (yellow-700); the measurements above confirm those values pass. Dark mode is unchanged.
2. **Field and control edges** (`border-input`, the unchecked `Switch` track, active `ToggleGroup`/`Tabs`
   fills) are about 1.3:1 (SC 1.4.11). Needs a design decision on `--input`; PR #53 keeps it as is.
3. **Homepage hero's rotating words** keep cycling for people who haven't asked for reduced motion, with no
   pause control (SC 2.2.2). Decided: with reduced motion on, they show as a plain list instead.
4. **Recipe tree nodes** aren't reachable by keyboard; the cost table beside the tree links every ingredient,
   so it's the keyboard equivalent (SC 2.1.1). A "view as list" option would make that clearer.
5. **Command search box** has no focus style beyond its caret (allowlisted in the test).
6. **Field-level errors** in the dev item upload dialog only show as toasts (SC 3.3.1). The character
   dialogs show name errors under the field.
7. **Saved outfits and characters delete with no confirm or undo** (section 12).
8. **The saved-outfits combobox** has only a placeholder as its visible label (SC 3.3.2).

## 14. PR checklist

Before opening a PR that changes UI:

- [ ] `bun test` passes (including `accessibility-standard.test.ts`).
- [ ] New controls are native elements or primitives, with names that match what's on screen.
- [ ] New images have `alt`; new icons have `aria-hidden="true"`.
- [ ] Headings still go `h1` → `h2` → `h3` on every page you touched.
- [ ] Everything you added works with Tab, Enter, Space, Escape and arrow keys, with a visible focus ring.
- [ ] Loading, results and errors you added are announced.
- [ ] New colours pass the contrast table above in both themes; nothing relies on colour alone.
- [ ] New animation is `motion-safe:`; anything that loops has a pause.
