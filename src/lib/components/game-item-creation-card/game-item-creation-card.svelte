<script lang="ts">
    import * as Card from '#lib/components/ui/card/index.ts';
    import { Skeleton } from '#lib/components/ui/skeleton/index.ts';
    import GameItemTree from '#lib/components/game-item-creation-card/game-item-tree.svelte';
    import GameItemCreationXpTags from '#lib/components/game-item-creation-card/game-item-creation-xp-tags.svelte';
    import GameItemCreationCostTable from '#lib/components/game-item-creation-card/game-item-creation-cost-table.svelte';
    import GameItemCreationProfit from '#lib/components/game-item-creation-card/game-item-creation-profit.svelte';
    import { NATURE_RUNE_FALLBACK_PRICE } from '#lib/constants/alchemy.ts';
    import * as Tabs from '#lib/components/ui/tabs/index.ts';
    import { getPrimaryCreationSpec } from '#lib/helpers/creation-specs.ts';
    import type { GameItemCreationSpecs, IOsrsboxItemWithMeta } from '#lib/models/osrsbox-db-item.ts';

    interface GameItemTreeCardProps {
        gameItem: IOsrsboxItemWithMeta | null;
        loading: boolean;
        renderChart: boolean;
        /** What a nature rune costs, for the alch profits. */
        natureRunePrice?: number;
        /**
         * A newer item's tree is on its way while the previous one is still rendered. The card
         * stays as it is — swapping it for skeletons would destroy the chart and lose the
         * animation into the new tree — and says so instead.
         */
        refreshing?: boolean;
        rootClass?: string;
    }

    const {
        gameItem,
        loading,
        renderChart,
        natureRunePrice = NATURE_RUNE_FALLBACK_PRICE,
        refreshing = false,
        rootClass = '',
    }: GameItemTreeCardProps = $props();
    const creationSpec = $derived(getPrimaryCreationSpec(gameItem));
    const creationSpecs = $derived((gameItem?.creationSpecs ?? []) as GameItemCreationSpecs[]);
    const specOptions = $derived(
        creationSpecs.map((spec, index) => ({
            id: `spec-${index}`,
            label: `Recipe ${index + 1}`,
            spec,
        })),
    );
    let selectedSpecId = $state('');
    // Each recipe's ingredient cost for one item, reported by its cost table so the profit tiles can
    // use it.
    let itemCosts = $state<Record<string, number | null>>({});
    const selectedSpec = $derived(specOptions.find((opt) => opt.id === selectedSpecId)?.spec ?? creationSpec ?? null);

    $effect(() => {
        const firstOptionId = specOptions[0]?.id ?? '';
        if (!specOptions.find((opt) => opt.id === selectedSpecId)) {
            selectedSpecId = firstOptionId;
        }
    });

    const hasIngredients = $derived(renderChart && !!selectedSpec?.ingredients?.length);
</script>

<Card.Root class={rootClass} aria-busy={loading || refreshing}>
    {#if loading}
        <p class="sr-only">Loading recipe tree…</p>
        <Skeleton class="w-48 max-w-full h-5 ml-5 mt-8 mb-2" />
        <Skeleton class="w-60 max-w-full h-3 ml-5 mt-4 mb-2" />
        <Skeleton class="mx-5 mt-5 h-80" />
    {:else}
        <!-- Header -->
        <Card.Header>
            <Card.Title level={2} class="text-xl">Recipe tree</Card.Title>
            {#if refreshing}
                <Card.Description>Updating…</Card.Description>
            {/if}
        </Card.Header>

        <!-- Body -->
        {#if hasIngredients}
            <Tabs.Root value={selectedSpecId} onValueChange={(val) => (selectedSpecId = val)}>
                <!-- A tab strip with one tab in it is a control with nothing to choose. -->
                {#if specOptions.length > 1}
                    <div class="px-3 sm:px-5 mt-2 flex flex-wrap items-center gap-3">
                        <Tabs.List class="flex gap-2 flex-wrap w-fit">
                            {#each specOptions as option (option.id)}
                                <Tabs.Trigger value={option.id}>{option.label}</Tabs.Trigger>
                            {/each}
                        </Tabs.List>
                        <p class="text-xs text-muted-foreground">
                            There are {specOptions.length} ways to make this item.
                        </p>
                    </div>
                {/if}

                {#each specOptions as option (option.id)}
                    <Tabs.Content value={option.id} class="px-3 sm:px-5 pb-1">
                        <div class="flex flex-col gap-6 pt-2">
                            <div class="border rounded-md bg-muted/40 p-3">
                                <GameItemTree {gameItem} creationSpec={option.spec} />
                            </div>
                            <div
                                class="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start"
                            >
                                <GameItemCreationCostTable
                                    {gameItem}
                                    creationSpec={option.spec}
                                    onItemCostChange={(cost) => (itemCosts[option.id] = cost)}
                                />
                                <div class="flex flex-col gap-6">
                                    <GameItemCreationXpTags {gameItem} creationSpec={option.spec} />
                                    <GameItemCreationProfit
                                        {gameItem}
                                        {natureRunePrice}
                                        itemCost={itemCosts[option.id] ?? null}
                                    />
                                </div>
                            </div>
                        </div>
                    </Tabs.Content>
                {/each}
            </Tabs.Root>
        {:else}
            <Card.Content class="px-5 pb-6 text-sm text-muted-foreground">
                <p>We don't have ingredient data for this item yet.</p>
            </Card.Content>
        {/if}
    {/if}
</Card.Root>
