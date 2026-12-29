<script lang="ts">
    import { onMount } from 'svelte';
    import { onNavigate } from '$app/navigation';
    import '../app.css';
    import { markAppHydrated } from '#lib/helpers/deferred-page-data.ts';
    import * as Sidebar from '#lib/components/ui/sidebar/index.ts';
    import { Toaster } from '#lib/components/ui/sonner/index.ts';
    import NavMenu from '#lib/components/layout/nav-menu/nav-menu.svelte';
    import SiteHeader from '#lib/components/layout/site-header.svelte';
    import SiteFooter from '#lib/components/layout/site-footer.svelte';
    import { ModeWatcher } from 'mode-watcher';

    let { children, data } = $props();

    // This runs once the server-rendered page is on screen and hydrated, which is the point after
    // which a `load` may hand its page promises instead of finished data.
    onMount(markAppHydrated);

    onNavigate((navigation) => {
        if (navigation.shallow && navigation.type === 'goto') return;

        // Bail early if the browser doesn't support view transitions.
        if (!document.startViewTransition) return;

        return new Promise((resolve) => {
            document.startViewTransition(async () => {
                resolve();
                await navigation.complete;
            });
        });
    });
</script>

<svelte:head>
    <!-- Only the tags that are the same on every page. Each page renders its own title,
         description, canonical and share tags through SeoHead. -->
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Django" />
    <meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<Toaster />

<!-- The first thing a keyboard user reaches: jumps past the header and sidebar links. Hidden until
     it has focus. See docs/development/accessibility.md, "Page structure". -->
<a
    href="#main-content"
    class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-md focus:outline-hidden focus:ring-2 focus:ring-ring"
>
    Skip to main content
</a>

<Sidebar.Provider>
    <NavMenu showDevControls={data.showDevControls} />
    <!-- min-w-0 lets the content column shrink to the screen. Without it, a wide table on a guide
         page widens the whole column and the page scrolls sideways on a phone. -->
    <Sidebar.Inset class="min-w-0">
        <div class="w-full">
            <SiteHeader />
            <!-- The page's one `main` landmark. tabindex="-1" lets the skip link move focus here. -->
            <main id="main-content" class="outline-hidden" tabindex="-1">
                {@render children?.()}
            </main>
            <SiteFooter />
        </div>
    </Sidebar.Inset>
</Sidebar.Provider>

<ModeWatcher />

<style>
    :global(div[data-dialog-overlay]) {
        transition-duration: 300ms !important;
    }
</style>
