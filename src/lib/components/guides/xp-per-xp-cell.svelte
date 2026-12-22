<script lang="ts">
    import { formatGpPerXp } from '#lib/helpers/homepage.ts';
    import { netCostPerXp } from '#lib/helpers/guides.ts';
    import type { XpMethod } from '#lib/models/guides.ts';

    /** What each XP costs, or what it earns (in green) when making the item turns a profit. */
    const { method }: { method: XpMethod } = $props();

    const net = $derived(netCostPerXp(method));
</script>

{#if net < 0}
    <span class="text-positive"><span class="sr-only">Earns </span>+{formatGpPerXp(-net)}</span>
{:else}
    {formatGpPerXp(net)}
{/if}
