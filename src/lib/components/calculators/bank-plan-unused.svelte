<script lang="ts">
    import { tick } from 'svelte';
    import GuideSection from '#lib/components/guides/guide-section.svelte';
    import { Button } from '#lib/components/ui/button/index.ts';
    import { formatWithCommas } from '#lib/helpers/format-number.ts';
    import type { PlannerIngredient, PlannerItem } from '#lib/models/bank-planner.ts';

    /** The supplies a plan leaves alone. A whole bank can have hundreds, so only the first few show at once. */
    interface BankPlanUnusedProps {
        unused: PlannerIngredient[];
        items: ReadonlyMap<number, PlannerItem>;
    }

    const { unused, items }: BankPlanUnusedProps = $props();

    const INITIAL_COUNT = 24;
    let expanded = $state(false);
    const visible = $derived(expanded ? unused : unused.slice(0, INITIAL_COUNT));
    let list = $state<HTMLUListElement>();

    // The button goes away once pressed, so focus moves to the first supply it revealed rather than
    // dropping to the top of the page.
    async function showAll() {
        expanded = true;
        await tick();
        list?.querySelectorAll<HTMLElement>('li')[INITIAL_COUNT]?.focus();
    }
</script>

<GuideSection title="Not used" blurb="Supplies this plan can't use, or that cost too much for the XP they'd give.">
    <ul bind:this={list} role="list" class="flex flex-wrap gap-2 text-sm">
        {#each visible as { id, amount } (id)}
            <li
                tabindex="-1"
                class="rounded-md border bg-muted/30 px-3 py-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
            >
                {formatWithCommas(amount)} × {items.get(id)?.name ?? 'Unknown item'}
            </li>
        {/each}
    </ul>
    {#if visible.length < unused.length}
        <Button variant="outline" size="sm" class="self-start" onclick={showAll}>
            Show all {formatWithCommas(unused.length)}
        </Button>
    {/if}
</GuideSection>
