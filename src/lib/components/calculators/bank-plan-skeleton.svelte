<script lang="ts">
    import { Skeleton } from '#lib/components/ui/skeleton/index.ts';

    /** Placeholders shaped like the bank plan, shown while its recipes load. */
    const TILE_COUNT = 3;
    const ROW_COUNT = 5;
</script>

<div class="flex flex-col gap-10" aria-hidden="true">
    <div class="flex flex-col gap-3">
        <Skeleton class="h-7 w-48" />
        <div class="grid gap-3 sm:grid-cols-3">
            {#each { length: TILE_COUNT }, index (index)}
                <div class="flex flex-col gap-2 rounded-md border bg-muted/30 p-3">
                    <Skeleton class="h-3 w-24" />
                    <Skeleton class="h-6 w-28" />
                    <Skeleton class="h-3 w-32" />
                </div>
            {/each}
        </div>
    </div>
    <div class="flex flex-col gap-3">
        <Skeleton class="h-7 w-40" />
        {#each { length: ROW_COUNT }, index (index)}
            <Skeleton class="h-12 w-full" />
        {/each}
    </div>
</div>
