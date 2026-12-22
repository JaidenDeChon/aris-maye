<script lang="ts">
    import * as Select from '#lib/components/ui/select/index.ts';
    import { Label } from '#lib/components/ui/label/index.ts';
    import { accountTypeOptions, getAccountTypeOption, normalizeAccountType } from '#lib/models/account-type.ts';
    import type { AccountType } from '#lib/models/account-type.ts';

    const {
        value,
        onChange,
        idPrefix = 'account-type',
    }: {
        value?: AccountType | null;
        onChange: (next: AccountType) => void;
        idPrefix?: string;
    } = $props();

    const selected = $derived(normalizeAccountType(value));
    const selectedOption = $derived(getAccountTypeOption(selected));
    const selectId = $derived(`${idPrefix}-account-type`);
    const descriptionId = $derived(`${idPrefix}-account-type-description`);

    function handleChange(next: string) {
        onChange(normalizeAccountType(next));
    }
</script>

<div>
    <Label class="capitalize text-xs" for={selectId}>Account type</Label>
    <Select.Root type="single" value={selected} onValueChange={handleChange}>
        <Select.Trigger id={selectId} aria-describedby={descriptionId}>{selectedOption.label}</Select.Trigger>
        <Select.Content>
            <Select.Group>
                {#each accountTypeOptions as option (option.value)}
                    <Select.Item value={option.value}>{option.label}</Select.Item>
                {/each}
            </Select.Group>
        </Select.Content>
    </Select.Root>
    <p id={descriptionId} class="text-muted-foreground mt-1 text-xs">{selectedOption.description}</p>
</div>
