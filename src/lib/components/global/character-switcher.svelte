<script lang="ts">
    import { tick } from 'svelte';
    import { writable } from 'svelte/store';
    import { toast } from 'svelte-sonner';
    import { User, ChevronsUpDown, Plus, X, Pencil } from '@lucide/svelte';
    import { buttonVariants } from '#lib/components/ui/button/index.ts';
    import { getStoreRoot } from '#lib/stores/character-store.svelte.ts';
    import { getAccountTypeOption, isIronmanAccount } from '#lib/models/account-type.ts';
    import { removeSuppliesForCharacter } from '#lib/stores/bank-items-store.ts';
    import { Button } from '#lib/components/ui/button/index.ts';
    import * as Sidebar from '#lib/components/ui/sidebar/index.ts';
    import * as Popover from '#lib/components/ui/popover/index.ts';
    import { Separator } from '#lib/components/ui/separator/index.ts';
    import CharacterStatsDialogButton from '#lib/components/dialogs/character-stats-dialog.svelte';
    import type { CharacterProfile } from '#lib/models/player-stats.ts';

    const sidebar = Sidebar.useSidebar();

    // Controls whether the character switcher dropdown/popover is open.
    let open = writable(false);
    let contentRef = $state<HTMLElement | null>(null);

    const store = $derived(getStoreRoot());
    const characterList = $derived(store.characters);

    const activeCharacter = $derived.by(() => {
        const activeId = store.activeCharacter;
        return store.characters.find((c) => activeId === c.id);
    });
    const activeCharacterName = $derived(activeCharacter?.name || 'My character');

    // The mode has to be visible wherever the character is. Reading shop-and-alchemy numbers while
    // believing they are Grand Exchange numbers is the one failure this feature can't afford.
    const activeAccountType = $derived(getAccountTypeOption(activeCharacter?.accountType));
    const showAccountBadge = $derived(Boolean(activeCharacter) && isIronmanAccount(activeCharacter?.accountType));

    /**
     * Remove a character from the character list. If the removed character is the active character, sets the active
     * character to the first character in the list.
     * @param character
     */
    function removeCharacter(character: CharacterProfile): undefined {
        // Compute next list and persist it.
        const next = store.characters.filter((c) => c.id !== character.id);
        store.characters = next;
        removeSuppliesForCharacter(character.id);

        toast.info(`Character "${character.name}" has been removed.`);

        // The pressed button is gone, so put focus on the first character left (or the panel's
        // first button) rather than letting it fall to the top of the page.
        tick().then(() => {
            const target =
                contentRef?.querySelector<HTMLElement>('[data-character-select]') ??
                contentRef?.querySelector<HTMLElement>('button');
            target?.focus();
        });

        // If there are no characters left, clear active and exit.
        if (next.length === 0) {
            store.activeCharacter = undefined;
            return undefined;
        }

        // If the removed character was active, set the first remaining as active.
        if (store.activeCharacter === character.id) {
            const nextCharacter = next[0];
            if (nextCharacter) {
                // Wait for just a second so the user can see removal happen first, followed by the selection.
                setTimeout(() => {
                    selectCharacter(nextCharacter, false);
                }, 1000);
            }
        }
    }

    /**
     * Set the selected character as the active character.
     * @param character {CharacterProfile} The character to set as active.
     */
    function selectCharacter(character: CharacterProfile, closeDropdown = true): void {
        if (store.activeCharacter === character.id) {
            if (closeDropdown) closeCharacterSelection();
            return;
        }

        store.activeCharacter = character.id;
        toast.info(`Character "${character.name}" is now active.`);
        if (closeDropdown) closeCharacterSelection();
    }

    /**
     * Close the character selection dropdown.
     */
    function closeCharacterSelection() {
        open.set(false);
    }
</script>

<!--
    A popover, not a dropdown menu: each row holds plain buttons (select, edit, remove), and a menu
    only lets arrow keys reach menu items while Tab closes it, so keyboard users couldn't reach them.
-->
<Popover.Root bind:open={$open}>
    <Popover.Trigger>
        {#snippet child({ props })}
            <Sidebar.MenuButton
                {...props}
                size="lg"
                class="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
                <div
                    class="bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg"
                >
                    <User aria-hidden="true" />
                </div>
                <div class="grid flex-1 text-left text-sm leading-tight">
                    <span class="truncate font-semibold">Select Character</span>
                    <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span class="truncate">{activeCharacterName}</span>
                        {#if showAccountBadge}
                            <span
                                class="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                                title="{activeAccountType.label} — prices don't use the Grand Exchange"
                            >
                                {activeAccountType.shortLabel}
                                <!-- The title tooltip never reaches keyboard or screen reader users. -->
                                <span class="sr-only">
                                    {activeAccountType.label !== activeAccountType.shortLabel
                                        ? `(${activeAccountType.label})`
                                        : ''}, prices don't use the Grand Exchange
                                </span>
                            </span>
                        {/if}
                    </span>
                </div>
                <ChevronsUpDown class="ml-auto" aria-hidden="true" />
            </Sidebar.MenuButton>
        {/snippet}
    </Popover.Trigger>

    <Popover.Content
        class="w-[--bits-popover-anchor-width] min-w-56 rounded-lg"
        aria-labelledby="character-switcher-heading"
        bind:ref={contentRef}
        align="start"
        side={sidebar.isMobile ? 'bottom' : 'right'}
        sideOffset={4}
    >
        <p id="character-switcher-heading" class="text-muted-foreground px-2 py-1.5 text-xs font-semibold">
            Characters
        </p>

        <div class="flex flex-col gap-2">
            {#each characterList as character (character.id ?? character.name)}
                <div class="flex gap-1">
                    <!-- Make this character the active one. -->
                    <Button
                        variant="ghost"
                        class="flex-1 !justify-start gap-1.5"
                        aria-current={store.activeCharacter === character.id ? 'true' : undefined}
                        data-character-select
                        onclick={() => selectCharacter(character)}
                    >
                        <span class="truncate">{character.name}</span>
                        {#if isIronmanAccount(character.accountType)}
                            <span
                                class="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                            >
                                {getAccountTypeOption(character.accountType).shortLabel}
                                {#if getAccountTypeOption(character.accountType).label !== getAccountTypeOption(character.accountType).shortLabel}
                                    <span class="sr-only">({getAccountTypeOption(character.accountType).label})</span>
                                {/if}
                            </span>
                        {/if}
                    </Button>

                    <!-- Edit this character's levels. -->
                    <CharacterStatsDialogButton
                        onCharacterSelected={closeCharacterSelection}
                        triggerClass="{buttonVariants({ variant: 'ghost' })} !justify-start"
                        populateCharacter={character.name}
                    >
                        {#snippet trigger()}
                            <Pencil aria-hidden="true" />
                            <span class="sr-only">Edit {character.name}</span>
                        {/snippet}
                    </CharacterStatsDialogButton>

                    <!-- Remove character from store's `characters` list. -->
                    <Button
                        variant="ghost"
                        size="icon"
                        onclick={() => removeCharacter(character)}
                        aria-label={`Remove ${character.name}`}
                    >
                        <X aria-hidden="true" />
                    </Button>
                </div>
            {/each}
        </div>

        <Separator class="bg-muted -mx-1 my-1" />

        <!-- "Add character" button -->
        <CharacterStatsDialogButton
            onCharacterSelected={closeCharacterSelection}
            triggerClass="{buttonVariants({ variant: 'ghost' })} w-full !justify-start"
        >
            {#snippet trigger()}
                <div class="bg-background flex size-6 items-center justify-center rounded-md border">
                    <Plus class="size-4" aria-hidden="true" />
                </div>
                <span class="text-muted-foreground font-medium">Add character</span>
            {/snippet}
        </CharacterStatsDialogButton>
    </Popover.Content>
</Popover.Root>
