<script lang="ts">
    import { NATURE_RUNE_FALLBACK_PRICE, alchemyValueAfterRune } from '#lib/constants/alchemy.ts';
    import { geSaleAfterTax } from '#lib/constants/ge-tax.ts';
    import { formatGp, roundGp } from '#lib/helpers/format-number.ts';
    import StatTile from '#lib/components/global/stat-tile.svelte';
    import type { IOsrsboxItemWithMeta } from '#lib/models/osrsbox-db-item.ts';

    interface GameItemCreationProfitProps {
        gameItem: IOsrsboxItemWithMeta | null;
        /** What the ingredients for one item cost, from the cost table next to this. */
        itemCost: number | null;
        /** What a nature rune costs. Every alch burns one, so it comes off the alch profits. */
        natureRunePrice?: number;
    }

    const { gameItem, itemCost, natureRunePrice = NATURE_RUNE_FALLBACK_PRICE }: GameItemCreationProfitProps = $props();

    // The Grand Exchange keeps its tax from every sale, so the seller only sees what's left.
    const geValue = $derived(geSaleAfterTax(normalizeNumber(gameItem?.highPrice ?? gameItem?.lowPrice), gameItem?.id));
    const storeValue = $derived(normalizeNumber(gameItem?.cost));
    const highAlchValue = $derived(alchemyValueAfterRune(gameItem?.highalch, natureRunePrice));
    const lowAlchValue = $derived(alchemyValueAfterRune(gameItem?.lowalch, natureRunePrice));

    const options = $derived([
        {
            label: 'Sell on the GE',
            value: geValue,
            hint: geValue === null ? undefined : 'After the 2% GE tax',
            icon: '/other-images/grand-exchange.png',
        },
        {
            label: 'Base value',
            value: storeValue,
            icon: '/other-images/pot.png',
        },
        {
            label: 'High alch',
            value: highAlchValue,
            hint: highAlchValue === null ? undefined : 'Including nature runes',
            icon: '/spell-images/high-level-alchemy.png',
        },
        {
            label: 'Low alch',
            value: lowAlchValue,
            hint: lowAlchValue === null ? undefined : 'Including nature runes',
            icon: '/spell-images/low-level-alchemy.png',
        },
    ]);

    function normalizeNumber(value: number | null | undefined): number | null {
        return typeof value === 'number' ? value : null;
    }

    function formatDelta(value: number | null, baseline: number | null): string {
        if (value === null || baseline === null) return '—';
        const delta = value - baseline;
        const sign = delta > 0 ? '+' : '';
        return `${sign}${formatGp(delta)} gp`;
    }

    function deltaTone(value: number | null, baseline: number | null): 'neutral' | 'positive' | 'negative' | 'muted' {
        if (value === null || baseline === null) return 'muted';
        const delta = roundGp(value - baseline);
        if (delta === 0) return 'neutral';
        return delta > 0 ? 'positive' : 'negative';
    }
</script>

<section class="flex flex-col gap-2">
    <div>
        <h3 class="text-sm font-semibold">Profit per item made</h3>
        <p class="text-xs text-muted-foreground">What's left of each sale once the ingredients are paid for.</p>
    </div>
    <div class="grid grid-cols-2 gap-3">
        {#each options as option (option.label)}
            <StatTile
                label={option.label}
                value={formatDelta(option.value, itemCost)}
                tone={deltaTone(option.value, itemCost)}
                hint={option.hint}
            >
                {#snippet icon()}
                    <img src={option.icon} alt="" class="h-4 w-4 drop-shadow-sm" />
                {/snippet}
            </StatTile>
        {/each}
    </div>
</section>
