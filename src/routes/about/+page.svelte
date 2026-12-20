<script lang="ts">
    import SeoHead from '$lib/components/global/seo-head.svelte';
    import GuideHeader from '$lib/components/guides/guide-header.svelte';
    import GuideSection from '$lib/components/guides/guide-section.svelte';
    import { aboutSeo } from '$lib/seo/static-page-seo';
    import { Pencil } from 'lucide-svelte';

    const credits = [
        { name: 'OSRS Wiki', href: 'https://oldschool.runescape.wiki', purpose: 'item, recipe and shop data' },
        {
            name: 'OSRS Wiki Real-time Prices',
            href: 'https://prices.runescape.wiki/osrs',
            purpose: 'Grand Exchange prices',
        },
        {
            name: 'osrsreboxed-db',
            href: 'https://github.com/0xNeffarion/osrsreboxed-db',
            purpose: 'the original item database, a fork of OSRSBox',
        },
        { name: 'Wise Old Man', href: 'https://wiseoldman.net', purpose: 'skill level imports' },
        { name: 'OpenRS2 Archive', href: 'https://archive.openrs2.org', purpose: '3D models for the dressing room' },
        { name: 'scape.fashion', href: 'https://scape.fashion', purpose: 'colour matching in the dressing room' },
    ];

    /** Other OSRS outfit tools, for the note under the dressing room paragraph. */
    const otherOutfitTools = [
        {
            name: 'OSRS Outfit Creator for Blender',
            href: 'https://psyda.github.io/OSRS-Blender-CharacterCreator/',
            purpose: 'dress a character and send the model straight into Blender',
        },
        {
            name: 'Playerkit Renderer',
            href: 'https://chisel.weirdgloop.org/playerkit/',
            purpose: 'renders the player model wearing one item',
        },
        {
            name: 'scape.fashion',
            href: 'https://scape.fashion',
            purpose: 'finds items whose colours match',
        },
        {
            name: 'Fashionscape plugin for RuneLite',
            href: 'https://runelite.net/plugin-hub/show/fashionscape',
            purpose: 'try outfits on your character in game',
        },
    ];
</script>

<SeoHead seo={aboutSeo} />

<GuideHeader title="About Django" />

<section class="flex max-w-prose flex-col gap-4 text-base">
    <p>
        Hey, thanks for stopping in! This website, originally called GE Skiller and later Aris Maye, has been a passion
        project of mine since late 2023. The original idea was to figure out how my OSRS character could make a little
        more money, as it seemed I was always too broke to skill efficiently.
    </p>
    <p>
        The site has grown a lot since those early days, now featuring more detailed analyses of beneficial items, skill
        calculators, and (what I believe is) the only 3D model-based OSRS dressing room in existence.
    </p>
    <!-- A note in the style of an Obsidian callout. -->
    <aside class="flex flex-col gap-2 rounded-md border-l-4 border-blue-500 bg-blue-500/10 px-4 py-3" aria-label="Note">
        <p class="flex items-center gap-2 font-semibold text-blue-600 dark:text-blue-400">
            <Pencil class="size-4" aria-hidden="true" />
            Note
        </p>
        <p>Actually, I learned that there are other outfit tools out there. Here are some links to them:</p>
        <ul class="flex list-disc flex-col gap-1 pl-6">
            {#each otherOutfitTools as tool (tool.href)}
                <li>
                    <!-- External links, which resolve() doesn't apply to. -->
                    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
                    <a href={tool.href} target="_blank" rel="noopener" class="underline hover:text-primary"
                        >{tool.name}<span class="sr-only"> (opens in a new tab)</span></a
                    >: {tool.purpose}
                </li>
            {/each}
        </ul>
    </aside>
    <p>
        The site is still a work in progress and I plan to keep it free forever. If you appreciate my work and feel like
        supporting development, then thank you! There is a tip button in the website’s sidebar. Please let me know if
        you have any feedback or issues (also in the sidebar) and enjoy the site.
    </p>
    <p class="rs-font text-lg text-yellow-600 dark:text-yellow-400">Jaiden</p>
</section>

<GuideSection
    title="Credits"
    blurb="This site couldn’t have been possible without the continued use of some really amazing tooling:"
>
    <ul class="flex max-w-prose list-disc flex-col gap-2 pl-6 text-base">
        {#each credits as credit (credit.name)}
            <li>
                <!-- External links, which resolve() doesn't apply to. -->
                <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
                <a href={credit.href} target="_blank" rel="noopener" class="underline hover:text-primary"
                    >{credit.name}<span class="sr-only"> (opens in a new tab)</span></a
                >: {credit.purpose}
            </li>
        {/each}
    </ul>
</GuideSection>
