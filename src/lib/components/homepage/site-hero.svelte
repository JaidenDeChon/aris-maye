<script lang="ts">
    import { buttonVariants } from '$lib/components/ui/button';
    import CharacterStatsDialogButton from '../dialogs/character-stats-dialog.svelte';
    import { resolve } from '$app/paths';
    import { Shirt } from 'lucide-svelte';
    // Django ships as an AVIF inlined into the page itself, so he paints in the same frame as the
    // heading instead of arriving a moment later. The WebP file is only for browsers without AVIF.
    // Both are encoded from static/npc-images/django.png (AVIF quality 80, WebP quality 90).
    import djangoAvif from '$lib/assets/django.avif?inline';
    import djangoWebp from '$lib/assets/django.webp';
</script>

<div class="py-32 relative overflow-hidden">
    <div class="content-sizing relative flex flex-col justify-center items-start gap-6 z-20">
        <!-- Background effect with image and glow -->
        <div
            class="h-96 w-96 rounded-full bg-primary absolute top-full right-1/4 translate-x-1/2 -translate-y-1/2 z-0 blur-3xl scale-150 opacity-5 xl:opacity-15"
        ></div>
        <picture>
            <source type="image/avif" srcset={djangoAvif} />
            <img
                src={djangoWebp}
                alt=""
                width="320"
                height="860"
                decoding="sync"
                fetchpriority="high"
                class="w-64 h-auto absolute top-1/3 right-1/4 translate-x-1/2 -translate-y-1/4 z-10 opacity-15 transition-opacity xl:opacity-100"
            />
        </picture>

        <h1 class="rs-font-with-shadow dark:rs-font text-5xl md:text-6xl text-primary">Django</h1>

        <div class="text-lg flex flex-col gap-1 z-20">
            <span>
                Find the most profitable items to
                <!-- The cycling words are read once as a plain phrase; the moving list is hidden from screen readers. -->
                <span class="sr-only">craft, smith, fletch, steal, mine, farm, cook or brew</span>
                <!-- With reduced motion on, the words show as a plain list instead of cycling. -->
                <span aria-hidden="true" class="hidden text-primary font-extrabold motion-reduce:inline"
                    >craft, smith, fletch, steal, mine, farm, cook or brew</span
                >
                <span
                    aria-hidden="true"
                    class="motion-reduce:hidden text-primary font-extrabold inline-flex flex-col h-[calc(theme(fontSize.base)*theme(lineHeight.tight))] md:h-[calc(theme(fontSize.base)*theme(lineHeight.tight))] overflow-hidden"
                >
                    <ul class="motion-safe:animate-text-slide-8 block text-left leading-tight [&_li]:block">
                        <li>craft</li>
                        <li>smith</li>
                        <li>fletch</li>
                        <li>steal</li>
                        <li>mine</li>
                        <li>farm</li>
                        <li>cook</li>
                        <li>brew</li>
                        <li>craft</li>
                    </ul>
                </span>
                using your own skill levels
            </span>

            <p class="text-muted-foreground">Powered by hourly GE prices</p>
        </div>

        <!-- The 3D outfits button gets its own line. On phones all three stack with the same gap. -->
        <div class="flex flex-col gap-3 z-30">
            <div class="flex flex-col gap-3 md:flex-row">
                <CharacterStatsDialogButton triggerClass={buttonVariants({ variant: 'default' })}>
                    {#snippet trigger()}
                        <img src="/skill-images/skills.png" alt="" class="w-6 h-6" />
                        <span class="rs-font text-xl">Enter your skill levels</span>
                    {/snippet}
                </CharacterStatsDialogButton>

                <a href={resolve('/items')} class={buttonVariants({ variant: 'outline' })}>
                    <img src="/other-images/inventory-backpack.png" alt="" class="w-6 h-6" />
                    <span class="rs-font text-xl">Start browsing items</span>
                </a>
            </div>

            <a href={resolve('/transmog-dressing-room')} class="{buttonVariants({ variant: 'outline' })} md:self-start">
                <Shirt class="size-6" aria-hidden="true" />
                <span class="rs-font text-xl">Try on outfits in 3D</span>
            </a>
        </div>
    </div>
</div>
