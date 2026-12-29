<script lang="ts">
    import {
        ChevronLeft,
        ChevronRight,
        Download,
        Hand,
        Link,
        Maximize2,
        Minimize2,
        Palette,
        Pause,
        Play,
        RotateCcw,
        Search,
        Shirt,
    } from '@lucide/svelte';
    import { onMount, untrack } from 'svelte';
    import { toast } from 'svelte-sonner';
    import { goto } from '$app/navigation';
    import { page } from '$app/state';
    import SeoHead from '#lib/components/global/seo-head.svelte';
    import GuideHeader from '#lib/components/guides/guide-header.svelte';
    import ColourMatch from '#lib/components/transmog/colour-match.svelte';
    import WithTooltip from '#lib/components/transmog/with-tooltip.svelte';
    import EquipmentSlots from '#lib/components/transmog/equipment-slots.svelte';
    import GenderIcon from '#lib/components/transmog/gender-icon.svelte';
    import ItemPicker from '#lib/components/transmog/item-picker.svelte';
    import OutfitCost from '#lib/components/transmog/outfit-cost.svelte';
    import SavedOutfits from '#lib/components/transmog/saved-outfits.svelte';
    import TransmogViewer from '#lib/components/transmog/transmog-viewer.svelte';
    import { Button } from '#lib/components/ui/button/index.ts';
    import { Skeleton } from '#lib/components/ui/skeleton/index.ts';
    import type { Mesh } from '#lib/osrs-model/compose.ts';
    import type { Texture } from '#lib/osrs-model/rasterizer.ts';
    import type { Gender, WearableItem } from '#lib/osrs-model/types.ts';
    import { canonicalUrl } from '#lib/seo/page-seo.ts';
    import { transmogSeo } from '#lib/seo/static-page-seo.ts';

    import { buildOutfitMesh, emoteIcon, loadTransmogData, slotSprite, type TransmogData } from '#lib/transmog/data.ts';

    import {
        EMOTES,
        EMPTY_OUTFIT,
        equip,
        idleFor,
        isEmptyOutfit,
        outfitParams,
        SLOTS,
        unequip,
        validateOutfit,
        type Outfit,
    } from '#lib/transmog/outfit.ts';

    const { data } = $props();

    let outfit = $state<Outfit>(untrack(() => data.outfit));
    // Loaded once and never changed in place, so no deep reactivity (5,000 items would be slow to proxy).
    let transmog = $state.raw<TransmogData | null>(null);
    let loadError = $state(false);
    let mesh = $state.raw<Mesh | null>(null);
    let textures = $state.raw<Map<number, Texture>>(new Map());
    let selectedSlot = $state<number | null>(null);
    let viewer: TransmogViewer | undefined = $state();
    /** Holds the idle animation still (WCAG 2.2.2). Starts still for people who ask for less motion. */
    let paused = $state(false);

    onMount(() => {
        paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        loadTransmogData()
            .then((loaded) => {
                transmog = loaded;
                outfit = validateOutfit(outfit, loaded.items);
            })
            .catch((error) => {
                console.warn('Transmog data failed to load', error);
                loadError = true;
            });
        return () => clearTimeout(urlTimer);
    });

    // Rebuild the model whenever the outfit changes. Only the newest request wins.
    let build = 0;
    $effect(() => {
        const loaded = transmog;
        const current = outfit;
        if (!loaded) return;
        const token = ++build;
        buildOutfitMesh(loaded, current)
            .then((result) => {
                if (token !== build) return;
                textures = result.textures;
                mesh = result.mesh;
            })
            .catch((error) => {
                console.warn('Outfit failed to build', error);
                if (token === build) toast.error("That outfit couldn't be loaded. Try again in a moment.");
            });
    });

    // Keep the address bar in step with the outfit, so the link always shares what's on screen.
    let urlTimer: ReturnType<typeof setTimeout> | undefined;
    $effect(() => {
        const query = outfitParams(outfit).toString();
        clearTimeout(urlTimer);
        urlTimer = setTimeout(() => {
            const path = location.pathname + (query ? `?${query}` : '');
            if (path === location.pathname + location.search) return;
            try {
                // The path is the address bar's own, so it's already resolved.
                // eslint-disable-next-line svelte/no-navigation-without-resolve
                goto(path, { shallow: true, replace: true, state: { ...page.state } });
            } catch {
                // The router isn't ready yet; the next change writes it.
            }
        }, 250);
    });

    function pick(item: WearableItem): void {
        if (!transmog) return;
        outfit = equip(outfit, item, transmog.items);
    }

    function setGender(gender: Gender): void {
        outfit = { ...outfit, gender };
    }

    async function copyLink(): Promise<void> {
        const query = outfitParams(outfit).toString();
        const link = `${location.origin}${location.pathname}${query ? `?${query}` : ''}`;
        try {
            await navigator.clipboard.writeText(link);
            toast.success('Link copied');
        } catch {
            toast.error("Couldn't copy. Copy the address bar instead.");
        }
    }

    async function download(): Promise<void> {
        const blob = await viewer?.snapshot();
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'osrs-outfit.png';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    /** Tells search engines what the page is, under the names people search for. `<` is escaped so the JSON can't close the script tag. */
    const structuredData = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'OSRS 3D Outfit Viewer',
        alternateName: [
            'Django Dressing Room',
            'OSRS 3D Dressing Room',
            'OSRS fashionscape planner',
            'OSRS outfit planner',
            'OSRS transmog',
            'OSRS transmog dressing room',
            'OSRS dressing room',
        ],
        description: transmogSeo.description,
        url: canonicalUrl(transmogSeo.canonicalPath),
        applicationCategory: 'GameApplication',
        operatingSystem: 'Any',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    }).replaceAll('<', '\\u003c');
    // The closing tag is split so it doesn't end this component's own <script> block.
    const structuredDataTag = `<script type="application/ld+json">${structuredData}</` + 'script>';

    /** The outfit in words, for screen readers, since the 3D view is a picture (WCAG 1.1.1). */
    const outfitDescription = $derived.by(() => {
        if (!transmog) return '';
        const items = transmog.items;
        const worn = SLOTS.flatMap((slot) => {
            const id = outfit.equipment[slot.id];
            const item = id === undefined ? undefined : items.get(id);
            return item ? [`${item.name} (${slot.label.toLowerCase()})`] : [];
        });
        const body = outfit.gender === 'female' ? 'Female' : 'Male';
        return worn.length ? `${body} character wearing ${worn.join(', ')}.` : `${body} character wearing nothing.`;
    });

    /**
     * Arrow keys, Home and End move the choice in a tab list or radio group and focus it, as the
     * ARIA patterns expect. Each control's id is `${idPrefix}-${value}`.
     */
    function moveChoice<T extends string>(
        event: KeyboardEvent,
        values: readonly T[],
        current: T,
        idPrefix: string,
        set: (value: T) => void,
    ): void {
        const index = values.indexOf(current);
        const last = values.length - 1;
        const next =
            event.key === 'ArrowRight' || event.key === 'ArrowDown'
                ? index === last
                    ? 0
                    : index + 1
                : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
                  ? index === 0
                      ? last
                      : index - 1
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? last
                      : -1;
        if (next < 0) return;
        event.preventDefault();
        set(values[next]);
        document.getElementById(`${idPrefix}-${values[next]}`)?.focus();
    }

    /** Keeps Tab inside the enlarged view, since it covers the page behind it (WCAG 2.4.11). */
    let expandedPanel: HTMLDivElement | undefined = $state();
    function trapFocus(event: KeyboardEvent): void {
        if (!expanded || event.key !== 'Tab' || !expandedPanel) return;
        const focusable = [
            ...expandedPanel.querySelectorAll<HTMLElement>(
                'button:not([disabled]):not([tabindex="-1"]), [tabindex="0"], a[href]',
            ),
        ];
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    const viewerActions = [
        { label: 'Reset view', icon: RotateCcw, run: () => viewer?.resetView() },
        { label: 'Download image', icon: Download, run: download },
        { label: 'Copy link', icon: Link, run: copyLink },
    ];

    const turnControls = [
        { label: 'Turn left', icon: ChevronLeft, direction: -1 },
        { label: 'Turn right', icon: ChevronRight, direction: 1 },
    ] as const;

    const finders = [
        { value: 'search', label: 'Search', icon: Search },
        { value: 'match', label: 'Match colours', icon: Palette },
    ] as const;
    let finderMode = $state<(typeof finders)[number]['value']>('search');

    const characterTabs = [
        { value: 'equipment', label: 'Equipment', icon: Shirt },
        { value: 'emotes', label: 'Emotes', icon: Hand },
    ] as const;
    let characterTab = $state<(typeof characterTabs)[number]['value']>('equipment');

    /** The viewer is blown up to fill the window. */
    let expanded = $state(false);
    $effect(() => {
        if (!expanded) return;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => (document.body.style.overflow = overflow);
    });

    /** Height of the side-by-side row on wide screens: fills the window below the header, within reason. */
    const TALL = 'xl:h-[clamp(30rem,calc(100dvh-13rem),38rem)]';

    const genders: { value: Gender; label: string }[] = [
        { value: 'male', label: 'Male' },
        { value: 'female', label: 'Female' },
    ];
</script>

{#snippet removeAll(className = '')}
    <Button
        variant="outline"
        size="sm"
        class="h-9 gap-1.5 px-2.5 {className}"
        disabled={isEmptyOutfit(outfit)}
        onclick={() => (outfit = { ...EMPTY_OUTFIT, gender: outfit.gender })}
    >
        <img
            src={slotSprite('removeAll')}
            alt=""
            aria-hidden="true"
            class="h-[22px] w-[29px] [image-rendering:pixelated]"
        />
        Remove all
    </Button>
{/snippet}

<svelte:window onkeydown={(event) => expanded && event.key === 'Escape' && (expanded = false)} />

<SeoHead seo={transmogSeo} />
<svelte:head>
    <!-- Built from constants above, with `<` escaped, so it's safe to inline. -->
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    {@html structuredDataTag}
</svelte:head>

<div class="content-sizing flex flex-col gap-6 pt-6 pb-10">
    <GuideHeader
        title="OSRS 3D Outfit Viewer & Fashionscape Planner"
        answer="Try on any outfit in OSRS, in 3D, in the Django Dressing Room."
    />

    <!-- Stays in the page, so screen readers hear the loading message change. -->
    <p class="sr-only" role="status">{!loadError && !transmog ? 'Loading the outfit viewer…' : ''}</p>
    {#if loadError}
        <div class="rounded-md border bg-muted/20 p-6 text-sm text-muted-foreground" role="alert">
            The outfit data isn't available right now. Please try again later.
        </div>
    {:else if !transmog}
        <div
            class="grid gap-4 rounded-lg border p-3 md:grid-cols-[minmax(0,1fr)_16rem] xl:grid-cols-[minmax(0,1fr)_18rem_16rem] xl:gap-6 {TALL}"
            aria-busy="true"
        >
            <Skeleton class="h-80 md:h-104 xl:h-full" />
            <Skeleton class="hidden md:block md:h-104 xl:h-full" />
            <Skeleton class="h-128 md:col-span-2 xl:col-span-1 xl:col-start-1 xl:row-start-1 xl:h-full" />
        </div>
    {:else}
        <!--
            One card holds the items, character and slots. Wide screens (xl, where the content column
            reaches full width): side by side at one height. Medium: character and slots over the items.
            Phones: one column, character first.
        -->
        <div
            class="grid gap-4 rounded-lg border p-3 md:grid-cols-[minmax(0,1fr)_16rem] xl:grid-cols-[minmax(0,1fr)_18rem_16rem] xl:grid-rows-1 xl:gap-6 {TALL}"
        >
            <div class="relative h-80 md:col-start-1 md:row-start-1 md:h-auto md:min-h-104 xl:col-start-2 xl:h-full">
                {#if expanded}
                    <button
                        type="button"
                        class="fixed inset-0 z-40 cursor-default bg-black/60"
                        aria-label="Shrink the character view"
                        onclick={() => (expanded = false)}
                    ></button>
                {/if}
                <!-- Enlarged, it covers the page like a dialog, so it acts like one. -->
                <div
                    bind:this={expandedPanel}
                    class={expanded
                        ? 'fixed inset-4 z-50 overflow-hidden rounded-lg border bg-background shadow-2xl md:inset-10'
                        : 'absolute inset-0'}
                    role={expanded ? 'dialog' : undefined}
                    aria-modal={expanded ? 'true' : undefined}
                    aria-label={expanded ? 'Character view' : undefined}
                    onkeydown={trapFocus}
                >
                    <TransmogViewer
                        bind:this={viewer}
                        manifest={transmog.manifest}
                        {mesh}
                        {textures}
                        idle={idleFor(outfit, transmog.manifest.stances)}
                        scale={expanded ? 1 : 0.8}
                        {paused}
                        description={outfitDescription}
                        class="h-full rounded-md bg-[radial-gradient(ellipse_at_center,hsl(var(--primary)/0.10),transparent_70%)]"
                    />
                    <div
                        class="absolute top-2 left-2 flex h-8 rounded-md border bg-background/80 p-0.5 backdrop-blur-sm"
                        role="radiogroup"
                        aria-label="Body"
                    >
                        {#each genders as option (option.value)}
                            <WithTooltip label={option.label} side="bottom">
                                {#snippet children(props)}
                                    <button
                                        {...props}
                                        id="body-{option.value}"
                                        type="button"
                                        role="radio"
                                        aria-checked={outfit.gender === option.value}
                                        aria-label={option.label}
                                        tabindex={outfit.gender === option.value ? 0 : -1}
                                        onkeydown={(event) =>
                                            moveChoice(
                                                event,
                                                genders.map((g) => g.value),
                                                outfit.gender,
                                                'body',
                                                setGender,
                                            )}
                                        class="flex h-full w-7 items-center justify-center rounded-sm transition-colors {outfit.gender ===
                                        option.value
                                            ? 'bg-primary text-primary-foreground'
                                            : 'text-muted-foreground hover:text-foreground'}"
                                        onclick={() => setGender(option.value)}
                                    >
                                        <GenderIcon gender={option.value} class="size-4" />
                                    </button>
                                {/snippet}
                            </WithTooltip>
                        {/each}
                    </div>
                    <div class="absolute top-2 right-2 flex gap-1" role="group" aria-label="Outfit actions">
                        {#each viewerActions as action (action.label)}
                            <WithTooltip label={action.label} side="bottom">
                                {#snippet children(props)}
                                    <Button
                                        {...props}
                                        variant="outline"
                                        class="size-8 bg-background/80 p-0 backdrop-blur-sm"
                                        aria-label={action.label}
                                        onclick={action.run}
                                    >
                                        <action.icon class="size-4" aria-hidden="true" />
                                    </Button>
                                {/snippet}
                            </WithTooltip>
                        {/each}
                        <WithTooltip label={paused ? 'Play animation' : 'Pause animation'} side="bottom">
                            {#snippet children(props)}
                                <Button
                                    {...props}
                                    variant="outline"
                                    class="size-8 bg-background/80 p-0 backdrop-blur-sm"
                                    aria-label={paused ? 'Play animation' : 'Pause animation'}
                                    onclick={() => (paused = !paused)}
                                >
                                    {#if paused}
                                        <Play class="size-4" aria-hidden="true" />
                                    {:else}
                                        <Pause class="size-4" aria-hidden="true" />
                                    {/if}
                                </Button>
                            {/snippet}
                        </WithTooltip>
                        <WithTooltip label={expanded ? 'Shrink' : 'Enlarge'} side="bottom">
                            {#snippet children(props)}
                                <Button
                                    {...props}
                                    variant="outline"
                                    class="size-8 bg-background/80 p-0 backdrop-blur-sm"
                                    aria-label={expanded ? 'Shrink the character view' : 'Enlarge the character view'}
                                    aria-pressed={expanded}
                                    onclick={() => (expanded = !expanded)}
                                >
                                    {#if expanded}
                                        <Minimize2 class="size-4" aria-hidden="true" />
                                    {:else}
                                        <Maximize2 class="size-4" aria-hidden="true" />
                                    {/if}
                                </Button>
                            {/snippet}
                        </WithTooltip>
                    </div>
                    <!-- Turning without a drag (WCAG 2.5.7), as the arrow keys do. -->
                    <div
                        class="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1"
                        role="group"
                        aria-label="Turn the character"
                    >
                        {#each turnControls as control (control.label)}
                            <WithTooltip label={control.label}>
                                {#snippet children(props)}
                                    <Button
                                        {...props}
                                        variant="outline"
                                        class="size-8 bg-background/80 p-0 backdrop-blur-sm"
                                        aria-label={control.label}
                                        onclick={() => viewer?.turn(control.direction)}
                                    >
                                        <control.icon class="size-4" aria-hidden="true" />
                                    </Button>
                                {/snippet}
                            </WithTooltip>
                        {/each}
                    </div>
                </div>
            </div>

            <!--
                From medium up the equipment slots and emotes share a tabbed panel, like the item finder;
                on phones they're an emote menu and a strip of slots.
            -->
            <div class="flex min-w-0 flex-col gap-3 md:col-start-2 md:row-start-1 xl:col-start-3">
                <div
                    class="hidden h-9 grid-cols-2 rounded-md border p-0.5 md:grid"
                    role="tablist"
                    aria-label="Character"
                >
                    {#each characterTabs as tab (tab.value)}
                        <button
                            id="character-tab-{tab.value}"
                            type="button"
                            role="tab"
                            aria-selected={characterTab === tab.value}
                            aria-controls="character-panel"
                            tabindex={characterTab === tab.value ? 0 : -1}
                            onkeydown={(event) =>
                                moveChoice(
                                    event,
                                    characterTabs.map((t) => t.value),
                                    characterTab,
                                    'character-tab',
                                    (value) => (characterTab = value),
                                )}
                            class="flex items-center justify-center gap-1.5 rounded-md px-3 text-sm transition-colors {characterTab ===
                            tab.value
                                ? 'bg-primary text-primary-foreground'
                                : 'text-muted-foreground hover:text-foreground'}"
                            onclick={() => (characterTab = tab.value)}
                        >
                            <tab.icon class="size-4" aria-hidden="true" />
                            {tab.label}
                        </button>
                    {/each}
                </div>
                <div
                    id="character-panel"
                    role="tabpanel"
                    aria-labelledby="character-tab-{characterTab}"
                    class="hidden flex-1 flex-col gap-3 md:flex"
                >
                    {#if characterTab === 'equipment'}
                        <div class="flex flex-1 items-center justify-center">
                            <EquipmentSlots
                                {outfit}
                                items={transmog.items}
                                selected={selectedSlot}
                                layout="grid"
                                onselect={(slot) => (selectedSlot = slot)}
                            />
                        </div>
                        {@render removeAll('w-full')}
                    {:else}
                        <div class="grid grid-cols-4 gap-1">
                            {#each EMOTES as emote (emote.key)}
                                <WithTooltip label={emote.label}>
                                    {#snippet children(props)}
                                        <button
                                            {...props}
                                            type="button"
                                            class="flex aspect-square items-center justify-center rounded-sm border bg-muted/30 hover:border-primary/60 hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
                                            aria-label={emote.label}
                                            onclick={() => viewer?.playEmote(emote.key, emote.label)}
                                        >
                                            <img
                                                src={emoteIcon(emote.key)}
                                                alt=""
                                                width="48"
                                                height="48"
                                                class="size-9 [image-rendering:pixelated]"
                                            />
                                        </button>
                                    {/snippet}
                                </WithTooltip>
                            {/each}
                        </div>
                    {/if}
                </div>

                <div class="flex gap-2 md:hidden">
                    <select
                        class="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm"
                        aria-label="Play an emote"
                        onchange={(event) => {
                            const key = event.currentTarget.value;
                            const emote = EMOTES.find((e) => e.key === key);
                            if (emote) viewer?.playEmote(emote.key, emote.label);
                            event.currentTarget.value = '';
                        }}
                    >
                        <option value="">Play an emote…</option>
                        {#each EMOTES as emote (emote.key)}
                            <option value={emote.key}>{emote.label}</option>
                        {/each}
                    </select>
                    {@render removeAll()}
                </div>
                <div class="md:hidden">
                    <EquipmentSlots
                        {outfit}
                        items={transmog.items}
                        selected={selectedSlot}
                        layout="strip"
                        onselect={(slot) => (selectedSlot = slot)}
                    />
                </div>
            </div>

            <!-- The tabs sit on top of the panel they switch, so it's clear what they change. -->
            <div
                class="flex h-128 min-w-0 flex-col gap-3 md:col-span-2 xl:col-span-1 xl:col-start-1 xl:row-start-1 xl:h-full"
            >
                <div class="grid h-9 grid-cols-2 rounded-md border p-0.5" role="tablist" aria-label="Find items">
                    {#each finders as finder (finder.value)}
                        <button
                            id="finder-tab-{finder.value}"
                            type="button"
                            role="tab"
                            aria-selected={finderMode === finder.value}
                            aria-controls="finder-panel"
                            tabindex={finderMode === finder.value ? 0 : -1}
                            onkeydown={(event) =>
                                moveChoice(
                                    event,
                                    finders.map((f) => f.value),
                                    finderMode,
                                    'finder-tab',
                                    (value) => (finderMode = value),
                                )}
                            class="flex items-center justify-center gap-1.5 rounded-md px-3 text-sm transition-colors {finderMode ===
                            finder.value
                                ? 'bg-primary text-primary-foreground'
                                : 'text-muted-foreground hover:text-foreground'}"
                            onclick={() => (finderMode = finder.value)}
                        >
                            <finder.icon class="size-4" aria-hidden="true" />
                            {finder.label}
                        </button>
                    {/each}
                </div>
                <div id="finder-panel" role="tabpanel" aria-labelledby="finder-tab-{finderMode}" class="min-h-0 flex-1">
                    {#if finderMode === 'search'}
                        <ItemPicker
                            itemList={transmog.itemList}
                            {outfit}
                            slot={selectedSlot}
                            onpick={pick}
                            onremove={(slot) => (outfit = unequip(outfit, slot))}
                            onclearslot={() => (selectedSlot = null)}
                        />
                    {:else}
                        <ColourMatch
                            itemList={transmog.itemList}
                            items={transmog.items}
                            {outfit}
                            slot={selectedSlot}
                            onpick={pick}
                            onremove={(slot) => (outfit = unequip(outfit, slot))}
                            onclearslot={() => (selectedSlot = null)}
                        />
                    {/if}
                </div>
            </div>
        </div>

        <div class="grid gap-6 md:grid-cols-2">
            <OutfitCost {outfit} items={transmog.items} />
            <SavedOutfits
                {outfit}
                characterId={data.characterId}
                items={transmog.items}
                onload={(saved) => transmog && (outfit = validateOutfit(saved, transmog.items))}
            />
        </div>
    {/if}

    <!-- Rendered on the server, so search engines see what the page is for before the 3D viewer loads. -->
    <section
        class="flex max-w-prose flex-col gap-3 text-sm text-muted-foreground"
        aria-labelledby="about-dressing-room"
    >
        <h2 id="about-dressing-room" class="text-base font-semibold text-foreground">
            About the OSRS 3D outfit viewer
        </h2>
        <p>
            The Django Dressing Room is a free 3D outfit viewer for Old School RuneScape. Pick any wearable item in the
            game, from a bronze full helm to rare boss drops, and see it on your character straight away. Drag the
            model, use the arrow keys or the turn buttons, to turn your character and check your fashionscape from every
            side.
        </p>
        <p>
            Models, textures and emotes come from game files. Switch between body types, play emotes like Wave and
            Dance, and download a picture of your look.
        </p>
        <h3 class="text-sm font-semibold text-foreground">Plan for fashionscape</h3>
        <ul class="flex list-disc flex-col gap-1 pl-5">
            <li>Search for items by name and fill each equipment slot, from head to boots.</li>
            <li>Use Match colours to find items whose colours go with a piece you already like.</li>
            <li>See what the whole outfit costs on the Grand Exchange, slot by slot.</li>
            <li>Save outfits in your browser, or copy a link that opens the same outfit for anyone.</li>
        </ul>
        <h3 class="text-sm font-semibold text-foreground">Frequently asked questions</h3>
        <dl class="flex flex-col gap-3">
            <div>
                <dt class="font-medium text-foreground">Is the outfit viewer free?</dt>
                <dd>Yes. There's no account to make and nothing to install. It runs in your browser.</dd>
            </div>
            <div>
                <dt class="font-medium text-foreground">Can I see an item from the back or the side?</dt>
                <dd>
                    Yes. The character is a real 3D model, so you can turn it all the way around. Reset view puts it
                    back to the front.
                </dd>
            </div>
            <div>
                <dt class="font-medium text-foreground">Can I dress up one of my own characters?</dt>
                <dd>
                    Yes. Add a character under My characters, open it in the dressing room from there, and save the
                    outfit to that character.
                </dd>
            </div>
            <div>
                <dt class="font-medium text-foreground">Does it work on a phone?</dt>
                <dd>Yes. Drag the model with your finger, or tap the turn buttons, to turn it.</dd>
            </div>
        </dl>
    </section>

    <footer class="flex max-w-prose flex-col gap-1.5 border-t pt-4 text-xs text-muted-foreground">
        <p>
            Models, textures and emotes come from the game's own files{transmog?.manifest.source.build
                ? ` (build ${transmog.manifest.source.build})`
                : ''}, via the
            <a
                href="https://archive.openrs2.org"
                class="underline underline-offset-2 hover:text-foreground"
                rel="noopener noreferrer"
                target="_blank"
            >
                OpenRS2 Archive<span class="sr-only"> (opens in a new tab)</span>
            </a>. Colour matches come from
            <a
                href="https://scape.fashion"
                class="underline underline-offset-2 hover:text-foreground"
                rel="noopener noreferrer"
                target="_blank"
            >
                scape.fashion<span class="sr-only"> (opens in a new tab)</span>
            </a>'s API. Weapon stances come from
            <a
                href="https://github.com/geheur/weapon-animation-replacer"
                class="underline underline-offset-2 hover:text-foreground"
                rel="noopener noreferrer"
                target="_blank"
            >
                Weapon Animation Replacer<span class="sr-only">(opens in a new tab)</span>
            </a>

            and
            <a
                href="https://github.com/AlterRSPS/Alter"
                class="underline underline-offset-2 hover:text-foreground"
                rel="noopener noreferrer"
                target="_blank"
            >
                Alter<span class="sr-only"> (opens in a new tab)</span>
            </a>.
        </p>
        <p>
            Old School RuneScape and its content belong to Jagex Ltd. This site isn't made or endorsed by Jagex, OpenRS2
            or scape.fashion.
        </p>
    </footer>
</div>
