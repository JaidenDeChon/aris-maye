<script lang="ts">
    /**
     * Fills in a character's supplies from a bank copied out of RuneLite's Bank Memory plugin.
     * Nothing is saved until the player has seen what was read and what would change.
     */
    import { toast } from 'svelte-sonner';
    import { Button } from '#lib/components/ui/button/index.ts';
    import * as Dialog from '#lib/components/ui/dialog/index.ts';
    import { Label } from '#lib/components/ui/label/index.ts';
    import * as RadioGroup from '#lib/components/ui/radio-group/index.ts';
    import { Textarea } from '#lib/components/ui/textarea/index.ts';
    import { parseBankMemory, reviewPaste } from '#lib/helpers/bank-memory.ts';
    import { formatWithCommas } from '#lib/helpers/format-number.ts';
    import { addSupplies } from '#lib/helpers/supplies.ts';
    import type { ICharacterProfile } from '#lib/models/player-stats.ts';
    import { fetchItemSummaries } from '#lib/services/item-summary-service.ts';
    import {
        bankItemsStore,
        getSuppliesForCharacter,
        updateSuppliesForCharacter,
    } from '#lib/stores/bank-items-store.ts';

    interface Props {
        /** The character whose supplies are filled in. */
        character: Pick<ICharacterProfile, 'id' | 'name'>;
        open: boolean;
    }

    let { character, open = $bindable() }: Props = $props();

    const PLUGIN_URL = 'https://runelite.net/plugin-hub/show/bank-memory';
    /** Long enough to tell what went wrong, short enough to leave the rest of the dialog in view. */
    const MAX_LISTED = 10;

    const uid = $props.id();

    let text = $state('');
    let textBox = $state<HTMLTextAreaElement | null>(null);
    let mode = $state<'replace' | 'add'>('replace');

    const bank = $derived(parseBankMemory(text));
    const saved = $derived(getSuppliesForCharacter($bankItemsStore, character.id));
    const nothingReadable = $derived(text.trim() !== '' && bank.items.length === 0);

    // Saved supplies are looked up too, so the ones a new bank would remove can be named.
    const ids = $derived(
        open && bank.items.length
            ? [...new Set([...bank.items.map(({ id }) => id), ...saved.map(({ id }) => Number(id))])].join()
            : '',
    );
    let lookup = $state.raw<{ ids: string; names: Map<number, string> } | null>(null);
    let failedIds = $state('');
    let attempt = $state(0);

    $effect(() => {
        void attempt;
        if (!ids || lookup?.ids === ids) return;
        const requested = ids;
        const controller = new AbortController();
        failedIds = '';
        fetchItemSummaries(requested.split(',').map(Number), controller.signal)
            .then((items) => {
                lookup = { ids: requested, names: new Map(items.map(({ id, name }) => [id, name])) };
            })
            .catch((error) => {
                if (controller.signal.aborted) return;
                console.error('Failed to look up the pasted bank', error);
                failedIds = requested;
            });
        return () => controller.abort();
    });

    const failed = $derived(ids !== '' && failedIds === ids);
    const review = $derived(lookup && lookup.ids === ids ? reviewPaste(bank.items, saved, lookup.names) : null);
    const canSave = $derived(Boolean(review?.found.length));

    const count = (amount: number, one: string, many: string) =>
        `${formatWithCommas(amount)} ${amount === 1 ? one : many}`;

    /** The first few of a long list, and how many more there are. */
    function listed(names: string[]): string {
        const rest = names.length - MAX_LISTED;
        return names.slice(0, MAX_LISTED).join(', ') + (rest > 0 ? ` and ${formatWithCommas(rest)} more` : '');
    }

    const status = $derived.by(() => {
        if (!bank.items.length || failed) return '';
        if (!review) return `Checking ${count(bank.items.length, 'item', 'items')}…`;
        if (!review.found.length) return "None of these items are in the site's data, so there's nothing to save.";
        return `${count(review.found.length, 'item', 'items')} ready to save.`;
    });

    const removal = $derived.by(() => {
        if (!review) return '';
        if (!review.removed.length) return 'Every item you have saved is in this bank, so only amounts change.';
        return `Removes ${count(review.removed.length, 'item', 'items')} you have saved: ${listed(review.removed)}.`;
    });

    const modes = $derived([
        { value: 'replace', label: 'Replace them with this bank', detail: removal },
        {
            value: 'add',
            label: 'Add this bank to them',
            detail: 'Amounts go on top of what you have saved, so pasting the same bank twice counts it double.',
        },
    ]);

    function close() {
        open = false;
        text = '';
        mode = 'replace';
    }

    function save(event: SubmitEvent) {
        event.preventDefault();
        if (!review?.found.length) return;
        const pasted = review.found.map(({ id, quantity }) => ({ id, quantity }));
        updateSuppliesForCharacter(character.id, (items) => (mode === 'add' ? addSupplies(items, pasted) : pasted));
        toast.success(`Saved ${count(pasted.length, 'item', 'items')} to ${character.name}'s supplies.`);
        close();
    }
</script>

<Dialog.Root bind:open={() => open, (next) => (next ? (open = true) : close())}>
    <!-- Focus starts in the text box rather than on the link above it, so the bank can be pasted right away. -->
    <Dialog.Content
        class="flex max-h-[90dvh] max-w-xl flex-col gap-4 overflow-hidden p-0"
        onOpenAutoFocus={(event) => {
            event.preventDefault();
            textBox?.focus();
        }}
    >
        <Dialog.Header class="px-6 pt-6">
            <Dialog.Title>Paste your bank</Dialog.Title>
            <Dialog.Description>
                Fill in {character.name}'s supplies in one go, with the Bank Memory plugin for RuneLite.
            </Dialog.Description>
        </Dialog.Header>

        <form class="flex min-h-0 flex-1 flex-col" onsubmit={save}>
            <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-4 text-sm">
                <!-- Once a bank is in, what it would change needs the room more. -->
                {#if !bank.items.length}
                    <ol class="flex list-decimal flex-col gap-1 pl-5">
                        <li>
                            Install
                            <!-- An external link, which resolve() doesn't apply to. -->
                            <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
                            <a
                                href={PLUGIN_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                class="underline hover:text-brand"
                            >
                                Bank Memory<span class="sr-only"> (opens in a new tab)</span>
                            </a> in RuneLite, then open your bank in the game.
                        </li>
                        <li>
                            In the plugin's panel, right-click your items and choose
                            <span class="font-medium">Copy item data to clipboard</span>.
                        </li>
                        <li>Paste it below.</li>
                    </ol>
                {/if}

                <div class="flex flex-col gap-2">
                    <Label for="{uid}-bank">Your bank</Label>
                    <Textarea
                        id="{uid}-bank"
                        class="font-mono"
                        placeholder="Item id&#9;Item name&#9;Item quantity"
                        autocomplete="off"
                        spellcheck="false"
                        aria-invalid={nothingReadable ? 'true' : undefined}
                        aria-describedby={nothingReadable ? `${uid}-error` : undefined}
                        bind:ref={textBox}
                        bind:value={text}
                    />
                    {#if nothingReadable}
                        <p id="{uid}-error" class="text-xs text-destructive" role="alert">
                            That doesn't look like a bank. Each line needs an item's id, its name and how many you have,
                            the way Bank Memory copies them.
                        </p>
                    {/if}
                </div>

                <p class={status ? 'font-medium' : 'sr-only'} role="status">{status}</p>

                {#if failed}
                    <div class="flex flex-wrap items-center gap-3">
                        <p class="text-destructive" role="alert">Couldn't check these items.</p>
                        <Button type="button" variant="outline" size="sm" onclick={() => attempt++}>Try again</Button>
                    </div>
                {/if}

                {#if review}
                    {#if saved.length && review.found.length}
                        <div class="flex flex-col gap-3">
                            <p id="{uid}-mode" class="font-semibold">
                                {character.name} already has {count(saved.length, 'item', 'items')} saved
                            </p>
                            <RadioGroup.Root bind:value={mode} aria-labelledby="{uid}-mode" class="gap-3">
                                {#each modes as option (option.value)}
                                    <div class="flex gap-3">
                                        <RadioGroup.Item
                                            id="{uid}-{option.value}"
                                            value={option.value}
                                            aria-describedby="{uid}-{option.value}-detail"
                                            class="mt-0.5 shrink-0"
                                        />
                                        <div class="flex min-w-0 flex-col gap-1">
                                            <Label for="{uid}-{option.value}">{option.label}</Label>
                                            <p id="{uid}-{option.value}-detail" class="text-muted-foreground">
                                                {option.detail}
                                            </p>
                                        </div>
                                    </div>
                                {/each}
                            </RadioGroup.Root>
                        </div>
                    {/if}
                    {#if review.unknown.length}
                        <div class="rounded-md border bg-muted/30 p-4">
                            <h3 class="font-semibold">
                                {count(review.unknown.length, "item isn't", "items aren't")} in the site's data
                            </h3>
                            <p class="text-muted-foreground">
                                Left out: {review.unknown.map(({ name }) => name).join(', ')}.
                            </p>
                        </div>
                    {/if}
                    {#if bank.unreadable.length}
                        <div class="rounded-md border bg-muted/30 p-4">
                            <h3 class="font-semibold">
                                {count(bank.unreadable.length, 'line', 'lines')} couldn't be read
                            </h3>
                            <ul class="text-muted-foreground">
                                {#each bank.unreadable.slice(0, MAX_LISTED) as line (line.number)}
                                    <li class="truncate">Line {line.number}: {line.text}</li>
                                {/each}
                                {#if bank.unreadable.length > MAX_LISTED}
                                    <li>and {formatWithCommas(bank.unreadable.length - MAX_LISTED)} more</li>
                                {/if}
                            </ul>
                        </div>
                    {/if}
                {/if}
            </div>

            <Dialog.Footer class="gap-2 border-t px-6 py-4 sm:space-x-0">
                <Button type="button" variant="ghost" onclick={close}>Cancel</Button>
                <Button type="submit" disabled={!canSave}>
                    {#if !saved.length}Save supplies{:else if mode === 'add'}Add to supplies{:else}Replace supplies{/if}
                </Button>
            </Dialog.Footer>
        </form>
    </Dialog.Content>
</Dialog.Root>
