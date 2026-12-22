<script lang="ts">
    /**
     * Finds items in colours that go with something you're wearing (or any colour you pick), using
     * scape.fashion's colour matching, and puts them on with a click.
     */
    import { untrack } from 'svelte';
    import ListPager from '#lib/components/transmog/list-pager.svelte';
    import WithTooltip from '#lib/components/transmog/with-tooltip.svelte';
    import { itemIconPath } from '#lib/constants/calculators.ts';
    import type { WearableItem } from '#lib/osrs-model/types.ts';
    import { itemMainColour, slotSprite } from '#lib/transmog/data.ts';
    import { SLOTS, VISIBLE_SLOTS, type Outfit } from '#lib/transmog/outfit.ts';
    import {
        fetchItemColours,
        fetchMatches,
        nameIndex,
        toMatches,
        type Match,
        type MatchSource,
    } from '#lib/transmog/scape-fashion.ts';

    interface Props {
        itemList: WearableItem[];
        items: Map<number, WearableItem>;
        outfit: Outfit;
        /** Equipment slot to find items for, or null for all of them. */
        slot: number | null;
        onpick: (item: WearableItem) => void;
        onremove: (slot: number) => void;
        onclearslot: () => void;
    }

    const { itemList, items, outfit, slot, onpick, onremove, onclearslot }: Props = $props();

    /** Results asked of scape.fashion at a time. */
    const PAGE_SIZE = 40;
    /** Height of one row in CSS pixels (`h-11`), used to fit a whole page into the list. */
    const ROW_PX = 44;

    const index = $derived(nameIndex(itemList));
    const slotInfo = $derived(slot === null ? null : SLOTS.find((s) => s.id === slot));
    const equippedHere = $derived(slot === null ? undefined : outfit.equipment[slot]);

    /** Worn items, in equipment tab order. */
    const worn = $derived(
        VISIBLE_SLOTS.flatMap((s) => {
            const id = outfit.equipment[s.id];
            const item = id === undefined ? undefined : items.get(id);
            return item ? [item] : [];
        }),
    );

    type Choice = { kind: 'item'; id: number } | { kind: 'colour'; hex: string };
    let picked = $state<Choice | null>(null);

    /**
     * What to match against: what was picked, while it's still worn; otherwise the first worn item
     * outside the slot being searched, since that's usually the thing to match.
     */
    const choice = $derived.by((): Choice | null => {
        const current = picked;
        if (current?.kind === 'colour') return current;
        if (current?.kind === 'item' && worn.some((i) => i.id === current.id)) return current;
        const first = worn.find((i) => i.slot !== slot) ?? worn[0];
        return first ? { kind: 'item', id: first.id } : null;
    });
    const sourceItem = $derived(choice?.kind === 'item' ? items.get(choice.id) : undefined);

    let tradeableOnly = $state(false);
    let colourInput = $state('#7f1d1d');

    let swatches = $state<string[]>([]);
    /** Set when scape.fashion doesn't know the item, so its main colour is used instead. */
    let usedMainColour = $state(false);
    let matches = $state.raw<Match[]>([]);
    let loading = $state(false);
    let failed = $state(false);
    let unknownColours = $state(false);
    let page = 0;
    let lastPage = 0;
    let source: MatchSource | null = null;
    let seen = new Set<number>();
    let controller: AbortController | null = null;

    /** scape.fashion has more results than have been fetched. */
    const moreToFetch = $derived(!failed && source !== null && page < lastPage);

    // As many rows as fit, so a page never scrolls. Tracking the first row shown, rather than a page
    // number, keeps the same items in view when the list is resized.
    let listHeight = $state(0);
    const rowsPerPage = $derived(Math.max(1, Math.floor(listHeight / ROW_PX)));
    let first = $state(0);
    const pageStart = $derived.by(() => {
        const page = Math.floor(first / rowsPerPage);
        // Once everything's fetched, a page past the end (a fetch came back empty) steps back to the last.
        const lastPage = moreToFetch ? page : Math.max(0, Math.ceil(matches.length / rowsPerPage) - 1);
        return Math.min(page, lastPage) * rowsPerPage;
    });
    const shown = $derived(matches.slice(pageStart, pageStart + rowsPerPage));

    // Start over whenever what's matched, where, or for which body changes.
    $effect(() => {
        const current = choice;
        const item = sourceItem;
        const target = slot;
        const tradeable = tradeableOnly;
        const gender = outfit.gender;
        untrack(() => start(current, item, target, tradeable, gender));
        return () => controller?.abort();
    });

    async function start(
        current: Choice | null,
        item: WearableItem | undefined,
        target: number | null,
        tradeable: boolean,
        gender: Outfit['gender'],
    ): Promise<void> {
        controller?.abort();
        const own = new AbortController();
        controller = own;
        matches = [];
        swatches = [];
        usedMainColour = false;
        failed = false;
        unknownColours = false;
        source = null;
        page = 0;
        lastPage = 0;
        first = 0;
        if (!current) return;
        seen = new Set(item ? [item.id] : []);
        loading = true;
        try {
            let next: MatchSource;
            if (current.kind === 'colour') {
                next = { by: 'colour', colour: current.hex };
                swatches = [current.hex];
            } else if (item) {
                const colours = await fetchItemColours(item, own.signal);
                if (colours) {
                    next = { by: 'item', name: item.name };
                    swatches = colours;
                } else {
                    const hex = await itemMainColour(item, gender);
                    if (own.signal.aborted) return;
                    if (!hex) {
                        unknownColours = true;
                        return;
                    }
                    next = { by: 'colour', colour: hex };
                    swatches = [hex];
                    usedMainColour = true;
                }
            } else {
                return;
            }
            const result = await fetchMatches(
                { source: next, slot: target, tradeableOnly: tradeable, page: 0, pageSize: PAGE_SIZE },
                own.signal,
            );
            source = next;
            lastPage = result.lastPage;
            matches = toMatches(result.items, index, gender, seen);
        } catch (error) {
            if (own.signal.aborted) return;
            console.warn('Colour matching failed', error);
            failed = true;
        } finally {
            if (controller === own) loading = false;
        }
    }

    async function loadMore(): Promise<void> {
        if (loading || !moreToFetch || !source || !controller) return;
        const own = controller;
        loading = true;
        try {
            const result = await fetchMatches(
                { source, slot, tradeableOnly, page: page + 1, pageSize: PAGE_SIZE },
                own.signal,
            );
            page += 1;
            lastPage = result.lastPage;
            matches = [...matches, ...toMatches(result.items, index, outfit.gender, seen)];
        } catch (error) {
            if (own.signal.aborted) return;
            console.warn('Colour matching failed', error);
            failed = true;
        } finally {
            if (controller === own) loading = false;
        }
    }

    function retry(): void {
        start(choice, sourceItem, slot, tradeableOnly, outfit.gender);
    }

    // Fetch more while the page isn't full. Results that aren't wearable get dropped, so one fetch
    // can come back short and still leave it unfilled.
    $effect(() => {
        if (!loading && moreToFetch && matches.length < pageStart + rowsPerPage) untrack(loadMore);
    });

    let missingIcons = $state<Record<number, boolean>>({});
    const slotKey = (id: number) => SLOTS.find((s) => s.id === id)?.key ?? 'tile';
    const isSource = (item: WearableItem) => choice?.kind === 'item' && choice.id === item.id;

    /** What the list is doing, read out when it changes, since the list's own text isn't (WCAG 4.1.3). */
    const status = $derived.by(() => {
        if (!choice) return '';
        if (failed) return "Couldn't reach scape.fashion.";
        if (unknownColours) return 'This item has no colours to match.';
        if (loading && matches.length === 0) return 'Finding matches…';
        if (!loading && matches.length === 0) return 'No matches here.';
        return '';
    });
</script>

<div class="flex h-full min-h-0 flex-col gap-3">
    <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-semibold">
            {slotInfo ? `${slotInfo.label} slot` : 'All slots'}
        </h2>
        <div class="flex gap-3 text-xs">
            {#if equippedHere !== undefined && slot !== null}
                <button
                    type="button"
                    class="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    onclick={() => onremove(slot)}
                >
                    Take off
                </button>
            {/if}
            {#if slot !== null}
                <button
                    type="button"
                    class="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    onclick={onclearslot}
                >
                    Search all slots
                </button>
            {/if}
        </div>
    </div>

    <div class="flex flex-col gap-1.5">
        <span id="colour-source-label" class="text-xs text-muted-foreground">Match the colours of</span>
        <!--
            Toggle buttons rather than radios: the colour picker below is one of the choices, and a
            colour input can't be a radio.
        -->
        <div class="flex flex-wrap gap-1.5" role="group" aria-labelledby="colour-source-label">
            {#each worn as item (item.id)}
                <WithTooltip label={item.name}>
                    {#snippet children(props)}
                        <button
                            {...props}
                            type="button"
                            aria-pressed={isSource(item)}
                            aria-label={item.name}
                            class="flex size-10 items-center justify-center rounded-md border bg-muted/30 hover:border-primary/60 {isSource(
                                item,
                            )
                                ? 'border-primary ring-1 ring-primary'
                                : ''}"
                            onclick={() => (picked = { kind: 'item', id: item.id })}
                        >
                            <img
                                src={missingIcons[item.id] ? slotSprite(slotKey(item.slot)) : itemIconPath(item.id)}
                                alt=""
                                class="max-h-8 max-w-8 [image-rendering:pixelated]"
                                onerror={() => (missingIcons = { ...missingIcons, [item.id]: true })}
                            />
                        </button>
                    {/snippet}
                </WithTooltip>
            {/each}
            <label
                class="relative flex h-10 cursor-pointer items-center gap-2 rounded-md border bg-muted/30 px-2.5 text-sm hover:border-primary/60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring dark:has-[:focus-visible]:ring-primary {choice?.kind ===
                'colour'
                    ? 'border-primary ring-1 ring-primary'
                    : ''}"
                title="Pick a colour"
            >
                <span class="size-5 rounded-sm border" style:background-color={colourInput} aria-hidden="true"></span>
                Select colour
                <input
                    type="color"
                    class="absolute inset-0 cursor-pointer opacity-0"
                    aria-label={choice?.kind === 'colour' ? `Select colour, matching ${colourInput}` : 'Select colour'}
                    bind:value={colourInput}
                    onchange={() => (picked = { kind: 'colour', hex: colourInput })}
                    onclick={() => {
                        if (choice?.kind !== 'colour') picked = { kind: 'colour', hex: colourInput };
                    }}
                />
            </label>
        </div>
    </div>

    {#if swatches.length > 0}
        <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{sourceItem ? sourceItem.name : 'Colour'}</span>
            <div class="flex gap-1">
                {#each swatches as hex, i (i)}
                    <WithTooltip label="Match just this colour">
                        {#snippet children(props)}
                            <button
                                {...props}
                                type="button"
                                class="size-5 rounded-sm border hover:ring-2 hover:ring-primary"
                                style:background-color={hex}
                                aria-label="Match just {hex}"
                                onclick={() => {
                                    colourInput = hex;
                                    picked = { kind: 'colour', hex };
                                }}
                            ></button>
                        {/snippet}
                    </WithTooltip>
                {/each}
            </div>
        </div>
    {/if}
    {#if usedMainColour}
        <p class="text-xs text-muted-foreground">
            scape.fashion doesn't have this item, so these match its main colour.
        </p>
    {/if}

    <label class="flex items-center gap-2 text-sm">
        <input type="checkbox" class="size-4 accent-primary" bind:checked={tradeableOnly} />
        Tradeable only
    </label>

    <p class="sr-only" role="status">{status}</p>
    <ul
        bind:clientHeight={listHeight}
        class="min-h-0 flex-1 overflow-hidden rounded-md border bg-muted/20"
        aria-label="Matching items"
        aria-busy={loading}
    >
        {#if !choice}
            <li class="px-3 py-6 text-center text-sm text-muted-foreground">
                Put something on, or pick a colour, to find items that go with it.
            </li>
        {:else if failed}
            <li class="flex flex-col items-center gap-2 px-3 py-6 text-center text-sm text-muted-foreground">
                Couldn't reach scape.fashion.
                <button type="button" class="text-foreground underline underline-offset-2" onclick={retry}>
                    Try again
                </button>
            </li>
        {:else if unknownColours}
            <li class="px-3 py-6 text-center text-sm text-muted-foreground">
                This item has no colours to match. Pick another item or a colour.
            </li>
        {:else}
            {#each shown as { item, colors, match } (item.id)}
                {@const wearing = outfit.equipment[item.slot] === item.id}
                <li>
                    <button
                        type="button"
                        class="flex h-11 w-full items-center gap-3 px-3 text-left text-sm hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:focus-visible:ring-primary {wearing
                            ? 'bg-primary/10'
                            : ''}"
                        aria-pressed={wearing}
                        onclick={() => (wearing ? onremove(item.slot) : onpick(item))}
                    >
                        <span class="flex size-8 shrink-0 items-center justify-center">
                            <img
                                src={missingIcons[item.id] ? slotSprite(slotKey(item.slot)) : itemIconPath(item.id)}
                                alt=""
                                loading="lazy"
                                class="max-h-8 max-w-8 [image-rendering:pixelated] {missingIcons[item.id]
                                    ? 'opacity-40'
                                    : ''}"
                                onerror={() => (missingIcons = { ...missingIcons, [item.id]: true })}
                            />
                        </span>
                        <span class="min-w-0 flex-1 truncate">{item.name}</span>
                        <span class="flex shrink-0 gap-0.5" aria-hidden="true">
                            {#each colors as hex, i (i)}
                                <span class="size-3 rounded-[2px] border border-black/10" style:background-color={hex}
                                ></span>
                            {/each}
                        </span>
                        <span class="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                            {#if wearing}
                                <span class="text-brand">Worn</span>
                            {:else}
                                <span class="sr-only">Colour match </span>{Math.round(match * 100)}%
                            {/if}
                        </span>
                    </button>
                </li>
            {:else}
                {#if !loading}
                    <li class="px-3 py-6 text-center text-sm text-muted-foreground">No matches here.</li>
                {/if}
            {/each}
            {#if loading && shown.length === 0}
                <li class="px-3 py-6 text-center text-sm text-muted-foreground">Finding matches…</li>
            {/if}
        {/if}
    </ul>
    {#if choice && !failed && !unknownColours}
        <ListPager
            start={pageStart}
            count={shown.length}
            total={moreToFetch ? null : matches.length}
            hasNext={pageStart + rowsPerPage < matches.length || moreToFetch}
            onprev={() => (first = Math.max(0, pageStart - rowsPerPage))}
            onnext={() => (first = pageStart + rowsPerPage)}
        />
    {/if}
</div>
