<script lang="ts">
    import { resolve } from '$app/paths';

    /**
     * Links to the main pages, rendered on every page. On phones the sidebar only renders its links
     * once it's opened, so without these a crawler (which browses as a phone) would find no links
     * between pages.
     */
    const links = [
        { title: 'Browse items', href: resolve('items') },
        {
            title: '3D outfit viewer',
            href: resolve('transmog-dressing-room'),
        },
        { title: 'Guides', href: resolve('guides') },
        { title: 'Calculators', href: resolve('calculators') },
        { title: 'My characters', href: resolve('my-character') },
        { title: 'About', href: resolve('about') },
    ];
</script>

<footer class="content-sizing border-t py-6 text-sm text-muted-foreground">
    <nav aria-label="Site">
        <ul class="flex flex-wrap gap-x-5 gap-y-2">
            {#each links as link (link.href)}
                <li>
                    <!-- Already resolved above. -->
                    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
                    <a href={link.href} class="hover:text-foreground hover:underline">{link.title}</a>
                </li>
            {/each}
        </ul>
    </nav>
</footer>
