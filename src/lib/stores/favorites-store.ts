import { persisted } from 'svelte-persisted-store';
import { LocalStorageStoreNames } from '#lib/constants/enums/local-storage-store-names.ts';
import type { IGameItem } from '#lib/models/game-item.ts';

export const favoritesStore = persisted(LocalStorageStoreNames.FAVORITES_STORE, {
    favorites: [] as IGameItem['id'][],
});
