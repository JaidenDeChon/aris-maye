import { persisted } from 'svelte-persisted-store';
import { LocalStorageStoreNames } from '#lib/constants/enums/local-storage-store-names.ts';
import type { IGameItem } from '#lib/models/game-item.ts';

export const hiddenStore = persisted(LocalStorageStoreNames.HIDDEN_STORE ?? 'aris-maye-hidden', {
    hidden: [] as IGameItem['id'][],
});
