<script lang="ts">
    import { page } from '$app/state';
    import * as Sidebar from '#lib/components/ui/sidebar/index.ts';
    import { skillTreePages } from '#lib/constants/skill-tree-pages.ts';
    import {
        Home,
        Heart,
        Sword,
        EyeOff,
        User,
        BookOpen,
        TrendingUp,
        Sparkles,
        GraduationCap,
        Shield,
        Calculator,
        PiggyBank,
        Receipt,
        Shirt,
    } from '@lucide/svelte';
    import { favoritesStore } from '#lib/stores/favorites-store.ts';
    import { hiddenStore } from '#lib/stores/hidden-store.ts';
    import { resolve } from '$app/paths';
    import type { Path } from '$app/types';
    import { resolvePathname } from '#lib/helpers/resolve-pathname.ts';
    import { XP_GUIDE_SKILLS, type GuidePath } from '#lib/constants/guides.ts';
    import { skillIcon } from '#lib/helpers/homepage.ts';

    interface Item {
        title: string;
        url: Path;
        // Use if providing an icon with Lucide.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        icon?: any;
        // Use if using a custom image a san icon.
        iconString?: string;
        items?: Item[];
    }

    const primaryMenuItems: Item[] = [
        { title: 'Home', url: '', icon: Home },
        { title: 'Browse items', url: 'items', icon: Sword },
        {
            title: '3D Dressing room',
            url: 'transmog-dressing-room',
            icon: Shirt,
        },
        {
            title: 'My characters',
            url: 'my-character',
            icon: User,
        },
        {
            title: 'Favorites',
            url: 'favorites',
            icon: Heart,
        },
        {
            title: 'Hidden',
            url: 'hidden',
            icon: EyeOff,
        },
    ];

    const skills: Item[] = skillTreePages.map((skill) => ({
        title: skill.title,
        url: `items/${skill.slug}`,
        iconString: skill.icon,
    }));

    // "All guides" is lit only on the hub itself; the others also cover their sub-pages.
    const guides: { title: string; url: '/guides' | GuidePath; icon: typeof BookOpen; exact?: boolean }[] = [
        { title: 'All guides', url: '/guides', icon: BookOpen, exact: true },
        { title: 'Market report', url: '/guides/market', icon: TrendingUp },
        { title: 'High alch', url: '/guides/high-alch', icon: Sparkles },
        { title: 'Cheapest XP', url: '/guides/cheapest-xp', icon: GraduationCap },
        { title: 'Ironman money', url: '/guides/ironman-money-making', icon: Shield },
    ];

    // "All calculators" is lit only on the hub itself.
    const calculators: {
        title: string;
        href: string;
        icon?: typeof Calculator;
        iconString?: string;
        exact?: boolean;
    }[] = [
        {
            title: 'All calculators',
            href: resolve('calculators'),
            icon: Calculator,
            exact: true,
        },

        {
            title: 'Bank to XP',
            href: resolve('calculators/bank-to-xp'),
            icon: PiggyBank,
        },

        {
            title: 'GE tax',
            href: resolve('calculators/ge-tax'),
            icon: Receipt,
        },

        ...XP_GUIDE_SKILLS.map((skill) => ({
            title: skill.title,
            href: resolve('/calculators/[skill=xpSkill]', { skill: skill.slug }),
            iconString: skillIcon(skill.slug),
        })),
    ];

    const currentPath = $derived(page.url.pathname || '');
    const favoritesCount = $derived(($favoritesStore.favorites || []).length);
    const hiddenCount = $derived(($hiddenStore.hidden || []).length);

    /** Whether a link points at the page being shown; `exact` links don't cover their sub-pages. */
    function isCurrent(url: string, exact = true): boolean {
        return currentPath === url || (!exact && currentPath.startsWith(`${url}/`));
    }
</script>

<!-- The dot is decoration: each link also says it's the current page through aria-current. -->
{#snippet activeRouteIndicator()}
    <div aria-hidden="true" class="active-route-indicator size-3 bg-foreground ml-auto rounded-full opacity-10"></div>
{/snippet}

<Sidebar.Group>
    <Sidebar.GroupContent>
        <Sidebar.Menu>
            {#each primaryMenuItems as item (item.url)}
                <Sidebar.MenuItem>
                    <Sidebar.MenuButton>
                        {#snippet tooltipContent()}
                            {item.title}
                        {/snippet}
                        {#snippet child({ props })}
                            <!-- resolvePathname is resolve() with a wider type. -->
                            <!-- eslint-disable svelte/no-navigation-without-resolve -->
                            <a
                                href={resolvePathname(item.url)}
                                {...props}
                                aria-current={isCurrent(`/${item.url}`) ? 'page' : undefined}
                            >
                                <item.icon aria-hidden="true" />
                                <span>{item.title}</span>
                                <span class="ml-auto inline-flex items-center gap-2">
                                    {#if isCurrent(`/${item.url}`)}
                                        {@render activeRouteIndicator()}
                                    {/if}
                                    {#if item.title === 'Favorites' && favoritesCount > 0}
                                        <span
                                            class="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                                        >
                                            {favoritesCount}<span class="sr-only"> saved</span>
                                        </span>
                                    {/if}
                                    {#if item.title === 'Hidden' && hiddenCount > 0}
                                        <span
                                            class="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                                        >
                                            {hiddenCount}<span class="sr-only"> hidden</span>
                                        </span>
                                    {/if}
                                </span>
                            </a>
                            <!-- eslint-enable svelte/no-navigation-without-resolve -->
                        {/snippet}
                    </Sidebar.MenuButton>
                </Sidebar.MenuItem>
            {/each}
        </Sidebar.Menu>
    </Sidebar.GroupContent>
</Sidebar.Group>

<Sidebar.Group>
    <Sidebar.GroupLabel>Item trees</Sidebar.GroupLabel>
    <Sidebar.GroupContent>
        <Sidebar.Menu>
            {#each skills as skill (skill.title)}
                <Sidebar.MenuItem>
                    <Sidebar.MenuButton>
                        {#snippet tooltipContent()}
                            {skill.title}
                        {/snippet}
                        {#snippet child({ props })}
                            <!-- resolvePathname is resolve() with a wider type. -->
                            <!-- eslint-disable svelte/no-navigation-without-resolve -->
                            <a
                                href={resolvePathname(skill.url)}
                                {...props}
                                aria-current={isCurrent(`/${skill.url}`, false) ? 'page' : undefined}
                            >
                                {#if skill.icon}
                                    <skill.icon aria-hidden="true" />
                                {:else if skill.iconString}
                                    <img src={skill.iconString} alt="" class="w-4 h-4" />
                                {/if}
                                <span>{skill.title}</span>
                                {#if isCurrent(`/${skill.url}`, false)}
                                    {@render activeRouteIndicator()}
                                {/if}
                            </a>
                            <!-- eslint-enable svelte/no-navigation-without-resolve -->
                        {/snippet}
                    </Sidebar.MenuButton>
                </Sidebar.MenuItem>
            {/each}
        </Sidebar.Menu>
    </Sidebar.GroupContent>
</Sidebar.Group>

<Sidebar.Group>
    <Sidebar.GroupLabel>Guides</Sidebar.GroupLabel>
    <Sidebar.GroupContent>
        <Sidebar.Menu>
            {#each guides as guide (guide.url)}
                <Sidebar.MenuItem>
                    <Sidebar.MenuButton>
                        {#snippet tooltipContent()}
                            {guide.title}
                        {/snippet}
                        {#snippet child({ props })}
                            <a
                                href={resolve(guide.url)}
                                {...props}
                                aria-current={isCurrent(guide.url, guide.exact ?? false) ? 'page' : undefined}
                            >
                                <guide.icon aria-hidden="true" />
                                <span>{guide.title}</span>
                                {#if isCurrent(guide.url, guide.exact ?? false)}
                                    {@render activeRouteIndicator()}
                                {/if}
                            </a>
                        {/snippet}
                    </Sidebar.MenuButton>
                </Sidebar.MenuItem>
            {/each}
        </Sidebar.Menu>
    </Sidebar.GroupContent>
</Sidebar.Group>

<Sidebar.Group>
    <Sidebar.GroupLabel>Calculators</Sidebar.GroupLabel>
    <Sidebar.GroupContent>
        <Sidebar.Menu>
            {#each calculators as calculator (calculator.href)}
                <Sidebar.MenuItem>
                    <Sidebar.MenuButton>
                        {#snippet tooltipContent()}
                            {calculator.title} calculator
                        {/snippet}
                        {#snippet child({ props })}
                            <!-- Already resolved above. -->
                            <!-- eslint-disable svelte/no-navigation-without-resolve -->
                            <a
                                href={calculator.href}
                                {...props}
                                aria-current={isCurrent(calculator.href, calculator.exact ?? false)
                                    ? 'page'
                                    : undefined}
                            >
                                {#if calculator.icon}
                                    <calculator.icon aria-hidden="true" />
                                {:else if calculator.iconString}
                                    <img src={calculator.iconString} alt="" class="w-4 h-4" />
                                {/if}
                                <span>{calculator.title}</span>
                                {#if isCurrent(calculator.href, calculator.exact ?? false)}
                                    {@render activeRouteIndicator()}
                                {/if}
                            </a>
                            <!-- eslint-enable svelte/no-navigation-without-resolve -->
                        {/snippet}
                    </Sidebar.MenuButton>
                </Sidebar.MenuItem>
            {/each}
        </Sidebar.Menu>
    </Sidebar.GroupContent>
</Sidebar.Group>

<style>
    .active-route-indicator {
        view-transition-name: active-route-indicator;
    }
</style>
