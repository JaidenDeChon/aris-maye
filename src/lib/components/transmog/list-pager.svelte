<script lang="ts">
    /** Previous and next buttons under an item list, with which rows are showing. */
    import { ChevronLeft, ChevronRight } from '@lucide/svelte';
    import { formatWithCommas } from '#lib/helpers/format-number.ts';

    interface Props {
        /** Index of the first row on the page. */
        start: number;
        /** Rows on this page. */
        count: number;
        /** Every row there is, or null while more are still to come. */
        total: number | null;
        hasNext: boolean;
        onprev: () => void;
        onnext: () => void;
    }

    const { start, count, total, hasNext, onprev, onnext }: Props = $props();

    /**
     * aria-disabled rather than disabled, so a button that runs out of pages keeps focus instead of
     * dropping it to the top of the page (WCAG 2.4.3). It looks the same as before.
     */
    const pagerButton =
        'flex size-8 items-center justify-center rounded-md border hover:bg-muted/60 hover:text-foreground aria-disabled:pointer-events-none aria-disabled:opacity-40';

    const range = $derived(count === 0 ? '' : `${formatWithCommas(start + 1)}–${formatWithCommas(start + count)}`);
</script>

<div class="flex items-center justify-between gap-2 text-xs text-muted-foreground">
    <button
        type="button"
        class={pagerButton}
        aria-label="Previous page"
        aria-disabled={start === 0}
        onclick={() => start !== 0 && onprev()}
    >
        <ChevronLeft class="size-4" aria-hidden="true" />
    </button>
    <span class="tabular-nums" aria-live="polite">
        {range}{#if total !== null && count > 0}{` of ${formatWithCommas(total)}`}{/if}
    </span>
    <button
        type="button"
        class={pagerButton}
        aria-label="Next page"
        aria-disabled={!hasNext}
        onclick={() => hasNext && onnext()}
    >
        <ChevronRight class="size-4" aria-hidden="true" />
    </button>
</div>
