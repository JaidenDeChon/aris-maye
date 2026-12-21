# Django design system

The design standard for Django (the site formerly called Aris Maye and GE Skiller, at aris-maye.com). Feature code follows this document; the PR design audit (`/pr-audits:design-system-audit` from JaidenDeChon/PR-audits-and-workflows) judges every UI change against it.

- **Written:** 2026-12-20, from commit `c2b162e` (main at `54cd723` with open PRs #51 "Rename the site to Django" and #52 "Django as the only homepage NPC" merged on top).
- **Audit history:** dated audits live in [`audits/`](./audits/). They record findings at a point in time and are not rules.

## 1. Summary and sources

|               |                                                                                                                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stack         | SvelteKit 2 + Svelte 5, Tailwind CSS **3.4**, shadcn-svelte (Tailwind 3 registry, `tw3.shadcn-svelte.com`) on bits-ui 1.8, `tailwind-variants` for variants, `cn()` in `src/lib/utils.ts`, mode-watcher for dark mode |
| Token sources | `src/app.css` (`:root` / `.dark` HSL channel variables, utilities), `tailwind.config.ts` (colour mapping, radius, keyframes), `components.json`                                                                       |
| Code read     | 477 files under `src/`; counts below exclude `src/lib/components/ui/` unless stated                                                                                                                                   |
| Figma         | Not read: the Figma connector isn't connected, and no Figma link was found in the repo or project notes. This standard is derived from the code.                                                                      |
| Claude Design | "Aris Maye Share Preview" (2026-09-18): confirms the intended feel, gold title on a warm near-black, gold glow. Matches the code.                                                                                     |
| Live site     | Not viewed for this pass.                                                                                                                                                                                             |

Out of scope: accessibility (covered by its own audit), the generated share images in `src/lib/server/og/` (fixed art with their own palette, see §3.5).

## 2. Principles

1. **Gold on stone.** One brand colour (OSRS gold) over warm stone neutrals, in two tokens: `primary` for gold fills and `brand` for gold text. `brand` is the only gold used for text. No other hue carries brand meaning.
2. **Semantic tokens only in feature code.** Components and pages use `bg-background`, `text-muted-foreground`, `bg-primary`, `text-positive` and so on, never `text-emerald-500` or a hex value.
3. **The game font is for headings only.** `rs-font` (RuneScape) marks titles; everything else is the system sans stack.
4. **Variants, not class piles.** A look used in more than one place becomes a variant in the component's `tv()` map or a composite component.
5. **Calm, dense data UI.** `text-sm` body, `gap-2` rhythm, quiet panels (`bg-muted/30` + border) and colour reserved for meaning (gain, loss, selected, primary action).

## 3. Color

Format: HSL channel triplets (`H S% L%`) in `src/app.css`, mapped in `tailwind.config.ts` as `hsl(var(--x) / <alpha-value>)` so opacity modifiers work. Keep this format until a Tailwind 4 migration; don't mix in hex or oklch.

### 3.1 Primitives

The neutrals are Tailwind's **stone** scale; the brand is **yellow-400** for fills, with **yellow-700** for gold text in light mode (yellow-400 is about 1.5:1 on white). Values in parentheses are the Tailwind colour each triplet equals.

### 3.2 Semantic tokens

| Token                                   | Light                                                      | Dark                                                    | Used for                                                                                               | Status                                                          |
| --------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `--background`                          | `0 0% 100%` (white)                                        | `20 14.3% 4.1%` (stone-950)                             | Page                                                                                                   | kept                                                            |
| `--foreground`                          | `20 14.3% 4.1%` (stone-950)                                | `60 9.1% 97.8%` (stone-50)                              | Body text                                                                                              | kept                                                            |
| `--card`, `--popover` (+ `-foreground`) | = background / foreground                                  | = background / foreground                               | Cards, menus, popovers                                                                                 | kept                                                            |
| `--primary`                             | `47.9 95.8% 53.1%` (yellow-400)                            | same                                                    | Gold fills: primary button, selected state, active toggle. Never as text (use `brand`)                 | kept; no longer used for text                                   |
| `--brand`                               | `35.5 91.7% 32.9%` (yellow-700)                            | `47.9 95.8% 53.1%` (yellow-400)                         | Gold text: titles, wordmark, links, link hovers, gold figures. The only gold for text (4.9:1 on white) | **new**: replaces `text-primary`                                |
| `--primary-foreground`                  | `26 83.3% 14.1%`                                           | same                                                    | Text on gold                                                                                           | kept                                                            |
| `--secondary` (+ `-foreground`)         | stone-900 / stone-100                                      | stone-50 / stone-800                                    | Inverted button (rare)                                                                                 | kept                                                            |
| `--muted`                               | `60 4.8% 95.9%` (stone-100)                                | `12 6.5% 15.1%` (stone-800)                             | Panel and tile fills (with opacity, §3.3)                                                              | kept                                                            |
| `--muted-foreground`                    | `25 5.3% 43%` (stone-500, a touch darker)                  | `24 5.4% 63.9%` (stone-400)                             | Secondary text, labels, meta                                                                           | kept                                                            |
| `--accent` (+ `-foreground`)            | = muted / stone-900                                        | = muted / stone-50                                      | Hover fill in menus and ghost buttons                                                                  | kept                                                            |
| `--destructive`                         | `0 72.22% 50.59%` (red-600)                                | `0 90.6% 70.8%` (red-400)                               | Destructive buttons, error text (7.1:1 on the dark page)                                               | kept; dark value changed (D1)                                   |
| `--destructive-foreground`              | stone-50                                                   | stone-950                                               | Text on destructive fill (dark text on the light dark-mode red)                                        | kept; dark value changed (D1)                                   |
| `--positive`                            | `162.9 93.5% 24.3%` (emerald-700)                          | `160 84.1% 39.4%` (emerald-500)                         | Gain, profit, "pays you", gains value (5.5:1 on white)                                                 | **new**: replaces `text-emerald-500`                            |
| `--negative`                            | `345.3 82.7% 40.8%` (rose-700)                             | `349.7 89.2% 60.2%` (rose-500)                          | Loss, cost that goes against you (6.3:1 on white)                                                      | **new**: replaces `text-rose-500` and `text-red-500` for losses |
| `--border`                              | `20 5.9% 90%` (stone-200)                                  | stone-800                                               | Decorative borders and dividers (`*` gets `border-border`)                                             | kept                                                            |
| `--input`                               | `25 5.3% 44.7%` (stone-500)                                | stone-500                                               | Field and control outlines, Switch off track (4.8:1 light, 4.1:1 dark, for WCAG 1.4.11)                | **changed** from stone-200 / stone-800 (1.3:1)                  |
| `--ring`                                | `35.5 91.7% 32.9%` (yellow-700)                            | `35.5 91.7% 32.9%` (yellow-700)                         | Focus ring, gold in both modes (4.9:1 on white, 4:1 on the dark page)                                  | kept; light value changed (D3)                                  |
| `--sidebar-*`                           | `60 9.1% 97.8%` (stone-50) / `33.3 5.5% 32.4%` (stone-700) | `24 9.8% 10%` (stone-900) / `60 4.8% 95.9%` (stone-100) | Nav sidebar                                                                                            | kept; moved from zinc to stone (D2)                             |

`--positive` and `--negative` are named after the `tone` vocabulary the app already uses (`StatTile`, `HomeItemRow`: `positive | negative`). Use them as `text-positive`, `text-negative`, `bg-positive/10`, `border-positive/40`.

### 3.3 Surfaces and text levels

| Role                                    | Classes                                                                         | Notes                                                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Page                                    | `bg-background text-foreground`                                                 | Set on `body`                                                                                                                   |
| Panel (group of controls or stats)      | `rounded-md border bg-muted/30`                                                 | The standard quiet surface. `bg-muted/20` for a large area (viewer, list well), `bg-muted/40` only for a callout inside a panel |
| Interactive tile (link or button panel) | Panel + `transition-colors hover:border-primary/60 hover:bg-muted/60`           | One hover treatment for every tile                                                                                              |
| Card (content card with shadow)         | `<Card.Root>` or `.custom-card` (`rounded-xl border bg-card shadow p-6`)        | Item cards, character cards                                                                                                     |
| Translucent chrome                      | `bg-background/70` (controls), `.custom-bg-blur` (sticky header)                | Header and nav-footer controls only                                                                                             |
| Empty state                             | `rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground` | See §9 (EmptyState)                                                                                                             |
| Text levels                             | `text-foreground` > `text-muted-foreground`                                     | Two levels only. Never dim text with opacity; it drops below 4.5:1. Use `text-muted-foreground`                                 |

Hover fills snap to `hover:bg-muted/60` (today: `/50`, `/55`, `/60`).

### 3.4 Status map

| App state                                                    | Token                                                                   |
| ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Profit, positive margin, "Pays …", gains value, XP that pays | `positive`                                                              |
| Loss, negative margin, GE tax that leaves you worse off      | `negative`                                                              |
| Form error, failed load, destructive action                  | `destructive`                                                           |
| Selected, active tab, active toggle                          | `primary` fill with `primary-foreground`                                |
| Informational note (About page)                              | neutral callout: `rounded-md border-l-4 border-border bg-muted/30` (D5) |

Neutral or zero values stay `text-foreground`; muted figures use `text-muted-foreground`. Never colour a figure by its sign anywhere except through this map.

### 3.5 Domain and fixed colours

- **Item colours** in the transmog dressing room are data (from the game's model colours) and may be set with `style:background-color={hex}`. That is the only allowed inline colour in Svelte markup.
- **Brand logos** (Ko-fi, GitHub via `@icons-pack/svelte-simple-icons`) may use their brand colour, but define it once (one constant), not per instance.
- **Share images** (`src/lib/server/og/share-card-layout.ts`) are raster art and keep their own hex palette; their gold (`#f7c227`) is intentionally deeper than `primary`.
- **Charts** (ECharts in `game-item-tree.svelte`) read the CSS variables at runtime. Fallback values must be read from the same tokens, not copied as literals.

### 3.6 Rules

- Gold text is always `text-brand` (`hover:text-brand`, `group-hover:text-brand`). `text-primary` isn't used in feature code: yellow-400 text is about 1.5:1 on white. `bg-primary` / `border-primary` stay for fills and outlines, with `text-primary-foreground` on top.
- No hex, `rgb()`, `hsl(<numbers>)` or raw palette classes (`text-emerald-500`, `bg-white`, `border-neutral-300`) in components or pages. `hsl(var(--token))` is fine where a class can't reach (SVG `fill`, canvas, ECharts).
- A new colour role is added as a variable in both `:root` and `.dark`, mapped in `tailwind.config.ts` with `/ <alpha-value>`, and listed in §3.2.
- `dark:` colour patches mean a token is wrong; fix the token instead.

## 4. Typography

### 4.1 Families

| Family              | Source                                                                                                                                                   | Use                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Sans (body)         | Tailwind's default system stack (`tailwind.config.ts` `fontFamily.sans`)                                                                                 | Everything that isn't a title                                |
| RuneScape (display) | `static/fonts/runescape.woff2` (TTF fallback) via `@font-face` in `src/app.css`, preloaded in `src/app.html`, `font-display: swap`, fallback `monospace` | Titles only, through `.rs-font` / `.rs-font-with-shadow`     |
| Inter               | `@fontsource/inter`                                                                                                                                      | Share images only (`src/lib/server/og`). Not loaded on pages |

`.rs-font-with-shadow` adds a hard `0.042em` black drop shadow, the in-game look. Titles use it.

### 4.2 Roles

| Role              | Element                                                 | Classes                                                                                                                                                         |
| ----------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Display           | Homepage hero `h1`                                      | `rs-font-with-shadow text-5xl md:text-6xl text-brand`                                                                                                           |
| Page title        | `h1` via `<PageTitle>`                                  | `rs-font-with-shadow text-3xl md:text-4xl text-brand text-balance`                                                                                              |
| Band title        | Homepage section `h2` via `<HomeBand>`                  | `rs-font-with-shadow text-2xl md:text-3xl text-brand`                                                                                                           |
| Wordmark          | Header logo                                             | `rs-font-with-shadow text-lg min-[360px]:text-xl text-brand`                                                                                                    |
| Section title     | Content `h2` (guides, FAQ, related links, my character) | `text-xl md:text-2xl font-semibold`                                                                                                                             |
| Subsection title  | `h3` (item page panels, used-in)                        | `text-lg font-semibold leading-tight`                                                                                                                           |
| Panel title       | `h2`–`h4` inside a panel or card                        | `text-sm font-semibold`                                                                                                                                         |
| Lead              | One-line answer under a title                           | `max-w-prose text-base text-muted-foreground`                                                                                                                   |
| Body              | Default UI text                                         | `text-sm`                                                                                                                                                       |
| Meta              | Timestamps, hints, captions                             | `text-xs text-muted-foreground`                                                                                                                                 |
| Micro             | Count pills, level tags, keyboard hints                 | `text-2xs font-medium` (token to add to `tailwind.config.ts`: `0.625rem / 1rem`), replacing `text-[10px]` / `text-[11px]` / `text-[0.65rem]` / `text-[0.55rem]` |
| Stat value        | `<StatTile>` value                                      | `text-base sm:text-xl font-semibold tabular-nums`                                                                                                               |
| Numbers in tables | GP, XP, quantities                                      | add `tabular-nums`                                                                                                                                              |

Weights: `font-medium` (labels, links, buttons) and `font-semibold` (titles, emphasised figures). `font-bold`/`font-extrabold` snap to `font-semibold`. `font-normal` only to undo a parent weight.

Titles keep the shadow in both modes. Don't add `dark:rs-font`: it only re-sets the font family and does nothing (D4).

## 5. Spacing and layout

- **Scale:** Tailwind's default 0.25 rem steps. In use and allowed: `0.5, 1, 1.5, 2, 3, 4, 6, 8, 10, 14`. `gap-2` is the default gap (113 uses), `gap-3`/`gap-4` for looser groups, `gap-6` between page blocks.
- **Component padding:** tile `p-3`, panel `p-4`, card `p-6`, callout `px-4 py-3`, inline pill `px-1.5`.
- **Page column:** every page's content sits in `.content-sizing` (max `--content-max-width: 64rem` including `--content-gutter: 2rem` on each side). The header uses `.content-aligned-row` so its contents line up with the column. Prose stays within `max-w-prose`.
- **Page rhythm:** every page and section layout uses `pt-6 pb-10` inside `content-sizing` (D6); section layouts add `flex flex-col gap-10`.
- **Homepage rhythm:** `gap-10 md:gap-14` between bands, `gap-4` inside a band.
- **Breakpoints:** Tailwind defaults (`sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536`). Two arbitrary steps exist for very small phones (`min-[360px]`, `min-[400px]`); keep them to the header and don't add more.
- **App shell:** shadcn `Sidebar` (collapsible nav) + sticky `h-16` header with the blurred background, search trigger, Ironman toggle and theme toggle; footer below content.

## 6. Radius, elevation, z-index, borders

### 6.1 Radius

`--radius: 0.3rem` (4.8 px). The scale in `tailwind.config.ts`:

| Class          | Value                                | Use                                                   |
| -------------- | ------------------------------------ | ----------------------------------------------------- |
| `rounded-sm`   | `calc(var(--radius) - 4px)` ≈ 0.8 px | Inner segments of a segmented control                 |
| `rounded-md`   | `calc(var(--radius) - 2px)` ≈ 2.8 px | **Default**: buttons, inputs, panels, tiles, popovers |
| `rounded-lg`   | `var(--radius)` = 4.8 px             | Large panels and page sections, dialogs               |
| `rounded-xl`   | `calc(var(--radius) + 4px)` ≈ 8.8 px | Cards (`.custom-card`, `<Card.Root>`)                 |
| `rounded-full` |                                      | Pills, avatars, count badges                          |

`rounded` (no suffix) is mapped to the same value as `rounded-md` in `tailwind.config.ts` (D7), so it can't drift above it. Write `rounded-md` anyway.

### 6.2 Elevation

| Level       | Class               | Use                                                                 |
| ----------- | ------------------- | ------------------------------------------------------------------- |
| 0           | none                | Panels, tiles (border only)                                         |
| 1           | `shadow-sm`         | Large page sections on the item page                                |
| 2           | `shadow`            | Cards                                                               |
| 3           | `shadow-md`         | Popovers, menus, combobox lists                                     |
| 4           | `shadow-lg`         | Dialogs (shadcn default)                                            |
| Item sprite | `.game-item-shadow` | Drop shadow under game item images. The only way to shadow a sprite |

No raw `box-shadow` or `filter: drop-shadow(…)` in components.

### 6.3 Z-index layers

| Layer                 | Value        | Who                                                                        |
| --------------------- | ------------ | -------------------------------------------------------------------------- |
| Base / local stacking | `z-0`–`z-20` | Inside one component (hero art behind text)                                |
| Header                | `z-30`       | Sticky site header                                                         |
| Overlay               | `z-40`       | Scrims behind custom full-screen views                                     |
| Modal, popover, toast | `z-50`       | shadcn Dialog, Popover, Dropdown, Sonner; anything floating above the page |

No arbitrary `z-[…]`. A new floating element uses the shadcn primitive, which already sits on `z-50`.

### 6.4 Borders and opacity

- One border width (`border`, 1 px) in `border` colour everywhere; `border-dashed` only for empty states; `border-l-4` only for callouts.
- Opacity steps: `/10` (tinted fills), `/30` (panel fill), `/40` (tinted border), `/60` (hover fill and hover border), `/70`–`/80` (translucent chrome), `opacity-50` (disabled, de-emphasised sprite).

## 7. Motion

| Token                     | Value                                                              | Use                                                              |
| ------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Default transition        | Tailwind `transition-colors` / `transition-opacity` (150 ms, ease) | Hovers, toggles                                                  |
| `animate-fade-in`         | 0.3 s ease-out                                                     | Content that arrives after load (item names, sprites)            |
| `animate-fade-in-delayed` | 0.6 s ease-out, invisible for the first half                       | Late fallbacks (avatar initials). Not on `body` (D8)             |
| `animate-accordion-*`     | 0.2 s ease-out                                                     | Accordion                                                        |
| View transitions          | 90 / 210 / 300 ms, Material easings, in `src/app.css`              | Route changes, only with `prefers-reduced-motion: no-preference` |
| `animate-text-slide-8`    | 20 s loop                                                          | Hero rotating word list                                          |

Rules: no ad-hoc `duration-*`/`ease-*` (none today, keep it that way); new looping or entrance animations go behind `motion-safe:`; no `!important` timing overrides. The one exception is the global `@media (prefers-reduced-motion: reduce)` reset in `src/app.css` (from the accessibility standard, PR #55), which needs `!important` to cut every animation and transition short.

## 8. Iconography

- **Library:** Lucide, through **`@lucide/svelte`** (the Svelte 5 package). `lucide-svelte` is the legacy package and is being replaced (see audit). Brand logos only from `@icons-pack/svelte-simple-icons`. Game imagery (skills, items, spells, sprites) are PNGs from `static/`.
- **Sizes:** `size-4` (16 px) default and inside buttons (the Button forces `[&_svg]:size-4`); `size-5` for header controls and stat tile icons; `size-7` for item-page panel icons. No `h-[18px] w-[18px]`.
- **Colour:** icons inherit `currentColor`. The only filled icon is the favourite heart (`fill="hsl(var(--primary))"`).
- **Pixel art:** sprites shown above their native size get `[image-rendering:pixelated]`.
- **Inline SVG:** only for shapes Lucide doesn't have (the body-type icon in `gender-icon.svelte`).

## 9. Components

### 9.1 Primitives (`src/lib/components/ui`, shadcn-svelte, Tailwind 3 registry)

| Component                                                                                                                                                               | Variants / sizes allowed                                                                                                                                                                                                                                                                                                                                        | Notes                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Button                                                                                                                                                                  | `default` (one per view: the main action), `outline` (secondary, 26 uses), `ghost` (tertiary, cancel in dialogs, 15 uses), `destructive` (confirming a destructive action, only inside a dialog), `secondary`, `link` (gold text via `text-brand`), **`toolbar`** (new: translucent header and nav-footer controls). Sizes `default` (h-10), `sm`, `lg`, `icon` | Local changes from upstream: `overflow-hidden` in the base, `href` resolution for internal links, `toolbar` variant. `critical` was a duplicate of `destructive` and is removed |
| Badge                                                                                                                                                                   | `default`, `secondary`, `destructive`, `outline`                                                                                                                                                                                                                                                                                                                | Used through `IconBadge`. Add a `size: xs` (micro type, `px-1.5`, `leading-4`) to replace the hand-built count pills                                                            |
| Card                                                                                                                                                                    | Root / Header / Title / Description / Content / Footer                                                                                                                                                                                                                                                                                                          | Prefer it over `.custom-card` for new cards                                                                                                                                     |
| Dialog                                                                                                                                                                  |                                                                                                                                                                                                                                                                                                                                                                 | Footer: `ghost` Cancel, then the action. `rounded-lg`                                                                                                                           |
| Input, Label, Select, Switch, Tabs, ToggleGroup, Tooltip, Table, Skeleton, Avatar, Accordion, Breadcrumb, Command, DropdownMenu, Pagination, Separator, Sidebar, Sonner | upstream defaults                                                                                                                                                                                                                                                                                                                                               | Use these before building a control by hand                                                                                                                                     |
| Not used: Alert, AlertDialog, Collapsible, Drawer, Form, Menubar, RadioGroup, ScrollArea                                                                                |                                                                                                                                                                                                                                                                                                                                                                 | Either adopt (AlertDialog for confirmations, Alert for callouts) or delete; see audit A16                                                                                       |
| Missing                                                                                                                                                                 | Textarea, Checkbox                                                                                                                                                                                                                                                                                                                                              | Needed: raw `<textarea>` ×5, raw checkbox ×1. Add from the shadcn-svelte tw3 registry                                                                                           |

### 9.2 Composites (`src/lib/components/*`)

| Composite                               | Purpose                                                | Use when                          |
| --------------------------------------- | ------------------------------------------------------ | --------------------------------- |
| `PageTitle`                             | The page `h1` in the game font                         | Every page title                  |
| `GuideHeader`                           | Title, one-line answer, data freshness                 | Top of every guide and calculator |
| `GuideSection`, `GuideTable`            | Titled section and data table in guides                | Guide bodies                      |
| `HomeBand`                              | Homepage section with title, blurb, actions, "See all" | Homepage only                     |
| `StatTile`                              | Labelled number with tone and hint                     | Any single headline figure        |
| `HomeItemRow`, `CheapXpRow`, `ItemCard` | Item rows and cards                                    | Listing items                     |
| `IconBadge`                             | Icon + label + secondary text badge                    | Item metadata chips               |
| `WithTooltip`                           | Tooltip around any trigger                             | Icon-only controls                |

### 9.3 Composites that should exist (pattern built by hand 3+ times)

| Proposed                                | Replaces                                                                           | Today                                                                                            |
| --------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Panel` / `Tile` (or a `panel` utility) | `rounded-md border bg-muted/30 p-3/p-4` + the tile hover                           | ~20 places, opacity drifts between `/20`, `/30`, `/40`                                           |
| `EmptyState`                            | `rounded-md/lg border border-dashed p-4/p-6/p-8 text-center text-muted-foreground` | 6 places with 3 paddings and 2 radii                                                             |
| Segmented control                       | `grid grid-cols-2 rounded-md border p-0.5` + `role="tab"` buttons                  | 3 hand-built in the dressing room and feedback dialog. Use `ToggleGroup` (or `Tabs`) styled once |
| Micro badge                             | `rounded-full px-1.5 text-[10px] font-medium leading-4`                            | 8 places. Badge `size: xs`                                                                       |

## 10. Implementation rules

- **Where tokens live:** colours in `src/app.css` `:root`/`.dark`, mapped in `tailwind.config.ts` `theme.extend.colors`; radius, keyframes, animations and font sizes in `tailwind.config.ts`; layout variables (`--content-max-width`, `--content-gutter`) in `src/app.css`.
- **Adding a colour role:** variable in `:root` and `.dark` → map with `/ <alpha-value>` → add a row to §3.2.
- **Adding a variant:** edit the component's `tv()` map in `components/ui/<name>`, note it in §9.1 as a local change. Never pass the same class pile to more than one call site.
- **Composites** live outside `components/ui`, in the folder for their area (`global`, `guides`, `homepage`, `transmog`…).
- **`cn()`** for conditional classes.
- **Banned in feature code:** hex and numeric colour functions; raw palette classes; `text-primary` (use `text-brand`); `bg-white`/`text-black`; arbitrary sizes and colours (`text-[10px]`, `bg-[#…]`, `z-[…]`) without a comment saying why; `style=` for static values; raw `<button>`, `<input>`, `<select>`, `<textarea>`, hand-built dialogs or comboboxes where a primitive exists; a second icon library; `!important` (the only exception is the global `prefers-reduced-motion: reduce` reset in `src/app.css`, see §7).
- **Allowed arbitrary values:** layout grids (`grid-cols-[minmax(0,1fr)_16rem]`), viewport-clamped heights for the 3D viewer, bits-ui CSS variables (`w-[--bits-…]`), `data-[state=…]` selectors.

## 11. Decisions and open questions

**Decided 2026-12-21:** Jaiden chose to apply all nine recommendations (D3 as a gold ring in both modes, D7 as option a). The table records what was asked; the sections above show the result. D1 uses red-400 rather than red-500, matching the accessibility fixes, with dark text on destructive buttons.

| #   | Question                                                                                                                                                                                                                      | Options                                                                                                                                                                                                            | Recommendation                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| D1  | Dark `--destructive` (`0 62.8% 30.6%`) is a dark red that's hard to read as text on the near-black page, so two places patch it with `dark:text-red-400` and three others (my character, saved outfits, edit character) don't | a) lighten dark `--destructive` to about `0 84% 60%` (red-500), so text and buttons both read; b) keep it and add a separate `--destructive-text`                                                                  | **a**, as current shadcn themes do. Makes dark destructive buttons brighter |
| D2  | Sidebar tokens use zinc (hue 240) while every other neutral is stone (hue 20–60)                                                                                                                                              | a) switch to stone: light `60 9.1% 97.8%` / `33.3 5.5% 32.4%`, dark `24 9.8% 10%` / `60 4.8% 95.9%`; b) keep zinc                                                                                                  | **a**. Slightly warmer sidebar, matches the page                            |
| D3  | Focus ring is near-black in light mode and yellow-700 in dark                                                                                                                                                                 | a) gold in both (`--ring: var(--primary)`-equivalent); b) keep per mode                                                                                                                                            | Leave to the accessibility audit; just keep it one variable                 |
| D4  | `dark:rs-font` on titles does nothing (the shadow stays in dark mode)                                                                                                                                                         | a) drop `dark:rs-font` and keep the shadow in both modes; b) remove the shadow in dark mode on purpose with a `dark:[text-shadow:none]` utility                                                                    | **a** if the current look is what you want (it is what ships today)         |
| D5  | The About page's "Note" callout uses raw blue                                                                                                                                                                                 | a) add `--info` (+ foreground) tokens; b) restyle it as a neutral `Alert`                                                                                                                                          | **b**, it's the only info surface                                           |
| D6  | Two page rhythms: `py-6` vs `pt-6 pb-10`                                                                                                                                                                                      | a) `pt-6 pb-10` everywhere; b) `py-6` everywhere                                                                                                                                                                   | **a**: the footer needs the extra room                                      |
| D7  | Bare `rounded` (4 px) is bigger than `rounded-md` (2.8 px), and `rounded-sm` is ~1 px                                                                                                                                         | a) map `rounded` to `rounded-md` in the config (`DEFAULT: 'calc(var(--radius) - 2px)'`) and replace its 17 uses; b) raise `--radius` to `0.5rem` so the scale reads as shadcn intends (sm 4, md 6, lg 8, xl 12 px) | **a** keeps today's look. **b** is a visible softening and a brand call     |
| D8  | `body` fades in over 0.6 s with the first 0.3 s fully invisible, on every full page load and without a reduced-motion guard. PR #52 made Django paint in the first frame; this hides that frame                               | a) remove the body fade; b) shorten to `animate-fade-in` behind `motion-safe:`                                                                                                                                     | **a**                                                                       |
| D9  | RuneScape font ships as a TTF without preload, so titles swap from monospace                                                                                                                                                  | a) add a WOFF2 and `<link rel="preload">`; b) leave it                                                                                                                                                             | **a**                                                                       |

## 12. What this standard changes from today

- Adds `--positive` / `--negative` tokens and the status map; profit and loss colours go through them, darker in light mode so they read on white.
- Adds the `brand` text token: gold text is yellow-700 in light mode (titles, wordmark, links), yellow-400 in dark. **Visible change** in light mode.
- Adds the `toolbar` Button variant for header and nav-footer controls; removes the duplicate `critical` variant.
- Names the type roles, proposes the `text-2xs` micro size, and snaps section-title sizes.
- Fixes `components.json` `baseColor` to `stone` (it said `slate`; the CSS has always been stone).
- Makes `@lucide/svelte` the only icon package.
- Names z-index layers, elevation levels and the panel/tile/empty-state surfaces.
- Proposes Panel, EmptyState, segmented control and micro badge composites, and adding Textarea and Checkbox primitives.
- Flags nine design decisions (§11) for Jaiden.
