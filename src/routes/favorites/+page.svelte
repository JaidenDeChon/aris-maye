<script lang="ts">
    import PageTitle from '#lib/components/global/page-title.svelte';
    import SeoHead from '#lib/components/global/seo-head.svelte';
    import { favoritesSeo } from '#lib/seo/static-page-seo.ts';
    import { onMount } from 'svelte';
    import { favoritesStore } from '#lib/stores/favorites-store.ts';
    import ItemCard from '#lib/components/global/item-card.svelte';
    import type { IGameItem } from '#lib/models/game-item.ts';

    let loading = $state(true);

    let favorites = $derived($favoritesStore.favorites);
    let completeFavorites = $state([] as IGameItem[]);

    onMount(async () => {
        loading = true;
        if (!favorites.length) {
            completeFavorites = [];
            loading = false;
            return;
        }

        const params = favorites.join('&id=');
        const response = await fetch(`/api/game-items?id=${params}`);
        const result: IGameItem[] = await response.json();
        completeFavorites = result;
        loading = false;
    });
</script>

<SeoHead seo={favoritesSeo} />

<div>
    <PageTitle class="mb-4">Favorites</PageTitle>

    <!-- The skeleton cards say nothing on their own, so this announces the wait. -->
    <p class="sr-only" role="status">{loading ? 'Loading favorites…' : ''}</p>

    {#if loading}
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4" aria-hidden="true">
            {#each Array.from({ length: 5 }, (_, i) => i) as index (index)}
                <ItemCard {loading} />
            {/each}
        </div>
    {:else if completeFavorites.length === 0}
        <div class="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
            No favorites yet. Add items to your favorites to see them here.
        </div>
    {:else}
        <ul class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {#each completeFavorites as item (item.id)}
                <li class="min-w-0"><ItemCard {item} linkToItemPage allowHide={false} allowFavorite={true} /></li>
            {/each}
        </ul>
    {/if}
</div>
