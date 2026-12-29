<script lang="ts">
    import { get } from 'svelte/store';
    import { toast } from 'svelte-sonner';
    import { Heart } from '@lucide/svelte';
    import { Button } from '../ui/button';
    import { favoritesStore } from '#lib/stores/favorites-store.ts';
    import type { IOsrsboxItemWithMeta } from '#lib/models/osrsbox-db-item.ts';

    type FavoritableItem = Pick<IOsrsboxItemWithMeta, 'id' | 'name'>;

    const { gameItem }: { gameItem: FavoritableItem } = $props();

    const isFavorited = $derived.by(() => {
        if (!gameItem || !gameItem.id) return false;
        return $favoritesStore.favorites.includes(gameItem.id);
    });

    function handleFavorite() {
        if (!gameItem || !gameItem.id) return;

        let favorites = get(favoritesStore).favorites;
        let updatedFavorites;

        if (isFavorited) updatedFavorites = favorites.filter((id) => id !== gameItem?.id);
        else updatedFavorites = [...favorites, gameItem.id];

        favoritesStore.set({ favorites: updatedFavorites });
        toast.success(`"${gameItem.name}" has been ${isFavorited ? 'favorited' : 'unfavorited'}.`);
    }
</script>

<Button
    variant="outline"
    size="icon"
    class={[
        'rounded-full transition-colors text-muted-foreground hover:text-muted-foreground',
        isFavorited && 'text-brand hover:text-muted-foreground',
    ]}
    onclick={handleFavorite}
    aria-label={`Favorite ${gameItem.name}`}
    aria-pressed={isFavorited}
>
    <Heart fill={isFavorited ? 'hsl(var(--primary))' : 'transparent'} aria-hidden="true" />
</Button>
