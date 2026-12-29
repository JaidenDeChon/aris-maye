<script lang="ts">
    import { Button } from '#lib/components/ui/button/index.js';
    import { cn } from '#lib/utils.js';
    import PanelLeft from '@lucide/svelte/icons/panel-left';
    import type { ComponentProps } from 'svelte';
    import { useSidebar } from './context.svelte.js';

    let {
        ref = $bindable(null),
        class: className,
        onclick,
        ...restProps
    }: ComponentProps<typeof Button> & {
        onclick?: (e: MouseEvent) => void;
    } = $props();

    const sidebar = useSidebar();
</script>

<Button
    type="button"
    onclick={(e) => {
        onclick?.(e);
        sidebar.toggle();
    }}
    data-sidebar="trigger"
    aria-expanded={sidebar.isMobile ? sidebar.openMobile : sidebar.open}
    variant="ghost"
    size="icon"
    class={cn('h-7 w-7', className)}
    {...restProps}
>
    <PanelLeft aria-hidden="true" />
    <span class="sr-only">Toggle sidebar menu</span>
</Button>
