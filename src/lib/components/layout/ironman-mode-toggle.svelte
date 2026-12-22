<script lang="ts">
    import { onMount } from 'svelte';
    import { Switch } from '#lib/components/ui/switch/index.ts';
    import { activeIsIronman, setIronmanMode } from '#lib/stores/character-store.svelte.ts';

    /**
     * A shortcut to Ironman mode from the top bar. It flips the same switch every price on the site
     * reads (`activeIsIronman`), without changing the selected character.
     */

    // The mode lives in the browser, so the server renders it off until the page has loaded.
    let mounted = $state(false);
    onMount(() => (mounted = true));
    const ironman = $derived(mounted && activeIsIronman());
</script>

<label
    class="flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-md border border-input bg-background/70 px-2 text-sm text-foreground transition-colors hover:bg-muted/55 sm:px-3 lg:ml-auto"
    title="Ironman mode: prices from alching and shops only, nothing from the Grand Exchange"
>
    <img
        src="/other-images/ironman.png"
        alt=""
        class="h-[18px] w-[18px] [image-rendering:pixelated] transition-opacity {ironman ? '' : 'opacity-50'}"
    />
    <span class="hidden sm:inline" aria-hidden="true">Ironman</span>
    <!-- The title tooltip only reaches mouse users; this gives screen readers the same note. -->
    <span id="ironman-mode-hint" class="sr-only"
        >Prices from alching and shops only, nothing from the Grand Exchange.</span
    >
    <Switch
        checked={ironman}
        onCheckedChange={(value) => setIronmanMode(value)}
        aria-label="Ironman mode"
        aria-describedby="ironman-mode-hint"
        class="h-5 w-9 [&>span]:size-4 [&>span]:data-[state=checked]:translate-x-4"
    />
</label>
