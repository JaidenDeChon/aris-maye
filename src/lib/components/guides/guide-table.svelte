<script lang="ts">
    import type { Snippet } from 'svelte';
    import * as Table from '#lib/components/ui/table/index.ts';

    /**
     * A guide's table, scrolling sideways inside its own box so a phone never scrolls the whole page.
     * With no rows it shows `empty` instead.
     *
     * The box itself scrolls (the primitive's own wrapper is told not to), so that when the table is
     * wider than the screen the box can take keyboard focus and be scrolled with the arrow keys
     * (WCAG 2.1.1). It's only a tab stop while it actually overflows.
     */
    interface GuideTableProps {
        rowCount: number;
        empty: string;
        /** Names the table for screen readers, and the scroll box around it. */
        caption: string;
        head: Snippet;
        children: Snippet;
    }

    const { rowCount, empty, caption, head, children }: GuideTableProps = $props();

    let box = $state<HTMLDivElement | null>(null);
    let overflows = $state(false);

    $effect(() => {
        if (!box) return;
        const element = box;
        const measure = () => (overflows = element.scrollWidth > element.clientWidth + 1);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        if (element.firstElementChild) observer.observe(element.firstElementChild);
        return () => observer.disconnect();
    });
</script>

{#if rowCount}
    <!-- A scroll box has to be focusable to be scrolled from the keyboard (WCAG 2.1.1). -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
        bind:this={box}
        class="min-w-0 overflow-x-auto rounded-md border focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-hidden [&>div]:overflow-visible"
        role={overflows ? 'region' : undefined}
        aria-label={overflows ? caption : undefined}
        tabindex={overflows ? 0 : undefined}
    >
        <Table.Root class="text-sm [&_td]:px-3 [&_td]:py-2 [&_th]:h-10 [&_th]:px-3 [&_th]:whitespace-nowrap">
            <Table.Caption class="sr-only">{caption}</Table.Caption>
            <Table.Header>
                <Table.Row>
                    {@render head()}
                </Table.Row>
            </Table.Header>
            <Table.Body>
                {@render children()}
            </Table.Body>
        </Table.Root>
    </div>
{:else}
    <p class="rounded-md border border-dashed p-4 text-sm text-muted-foreground">{empty}</p>
{/if}
