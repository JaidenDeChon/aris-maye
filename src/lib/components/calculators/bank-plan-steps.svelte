<script lang="ts">
    import CalculatorItemCell from '#lib/components/calculators/calculator-item-cell.svelte';
    import GuideSection from '#lib/components/guides/guide-section.svelte';
    import GuideTable from '#lib/components/guides/guide-table.svelte';
    import * as Select from '#lib/components/ui/select/index.ts';
    import * as Table from '#lib/components/ui/table/index.ts';
    import { formatXp, sortSteps, type StepSort } from '#lib/helpers/bank-planner.ts';
    import { formatGpShort, skillIcon, skillLabel } from '#lib/helpers/homepage.ts';
    import type { BankPlan, PlannerItem, PlanStep } from '#lib/models/bank-planner.ts';

    /** What to make, step by step, with the skill filter and the sort order. */
    interface BankPlanStepsProps {
        plan: BankPlan;
        items: Map<number, PlannerItem>;
        /** The skills the player's supplies can train. */
        skills: string[];
        /** The one skill being planned for, or null for all of them. */
        skill: string | null;
        onSkillChange: (skill: string | null) => void;
        /** Why there are no steps, when there are none. */
        empty: string;
    }

    const { plan, items, skills, skill, onSkillChange, empty }: BankPlanStepsProps = $props();

    // Select needs a string for every choice, so "every skill" gets one of its own.
    const ALL_SKILLS = 'all';
    const SORTS: { value: StepSort; label: string }[] = [
        { value: 'order', label: 'Order to make them' },
        { value: 'xp', label: 'Most XP' },
        { value: 'gp', label: 'Best for gp' },
    ];

    let sort = $state<StepSort>('order');
    const steps = $derived(sortSteps(plan.steps, sort));
    const sortLabel = $derived(SORTS.find((option) => option.value === sort)?.label);
    const filterLabel = $derived(skill === null ? 'All skills' : skillLabel(skill));

    const nameOf = (id: number) => items.get(id)?.name ?? 'Unknown item';

    function usesText(step: PlanStep): string {
        const uses = step.uses.map(({ id, amount }) => `${amount.toLocaleString('en-US')} × ${nameOf(id)}`);
        if (step.fee > 0) uses.push(`${step.fee.toLocaleString('en-US')} gp`);
        return uses.join(', ');
    }
</script>

<GuideSection
    title="What to make"
    blurb={skill === null
        ? 'The mix that gets the most XP out of your supplies, counting every skill.'
        : `The mix that gets the most ${skillLabel(skill)} XP out of your supplies.`}
>
    {#snippet actions()}
        <div class="grid w-full grid-cols-2 gap-2 sm:ml-auto sm:flex sm:w-auto">
            <div class="min-w-0 sm:w-44">
                <Select.Root
                    type="single"
                    value={skill ?? ALL_SKILLS}
                    onValueChange={(value) => onSkillChange(value === ALL_SKILLS ? null : value)}
                >
                    <Select.Trigger aria-label="Skill: {filterLabel}">{filterLabel}</Select.Trigger>
                    <Select.Content>
                        <Select.Item value={ALL_SKILLS}>All skills</Select.Item>
                        {#each skills as option (option)}
                            <Select.Item value={option}>{skillLabel(option)}</Select.Item>
                        {/each}
                    </Select.Content>
                </Select.Root>
            </div>
            <div class="min-w-0 sm:w-48">
                <Select.Root type="single" value={sort} onValueChange={(value) => (sort = value as StepSort)}>
                    <Select.Trigger aria-label="Sort: {sortLabel}">{sortLabel}</Select.Trigger>
                    <Select.Content>
                        {#each SORTS as option (option.value)}
                            <Select.Item value={option.value}>{option.label}</Select.Item>
                        {/each}
                    </Select.Content>
                </Select.Root>
            </div>
        </div>
    {/snippet}

    <GuideTable rowCount={steps.length} {empty} caption="What to make with your supplies, and what each step gives">
        {#snippet head()}
            <Table.Head scope="col">Make</Table.Head>
            <Table.Head scope="col" class="text-right">How many</Table.Head>
            <Table.Head scope="col" class="text-right" aria-sort={sort === 'xp' ? 'descending' : undefined}>
                XP
            </Table.Head>
            <Table.Head scope="col" class="text-right" aria-sort={sort === 'gp' ? 'descending' : undefined}>
                GP
            </Table.Head>
            <Table.Head scope="col">Uses</Table.Head>
        {/snippet}
        {#each steps as step (step.recipe.key)}
            <Table.Row data-item-id={step.recipe.makes} data-made={step.made}>
                <Table.Cell>
                    <CalculatorItemCell item={{ id: step.recipe.makes, name: nameOf(step.recipe.makes) }} />
                </Table.Cell>
                <Table.Cell class="text-right tabular-nums">{step.made.toLocaleString('en-US')}</Table.Cell>
                <Table.Cell class="text-right whitespace-nowrap tabular-nums">
                    {#each step.xp as { skill: trained, amount } (trained)}
                        <span class="flex items-center justify-end gap-1.5 font-semibold">
                            {formatXp(amount)}
                            <span class="sr-only">{skillLabel(trained)} XP</span>
                            <img src={skillIcon(trained)} alt="" class="size-4 object-contain" />
                        </span>
                    {:else}
                        <span class="text-muted-foreground">None</span>
                    {/each}
                </Table.Cell>
                <Table.Cell
                    class="text-right tabular-nums {step.gp > 0 ? 'text-positive' : step.gp < 0 ? 'text-negative' : ''}"
                >
                    {formatGpShort(step.gp, true)}
                </Table.Cell>
                <Table.Cell class="min-w-56 text-muted-foreground">{usesText(step)}</Table.Cell>
            </Table.Row>
        {/each}
    </GuideTable>
</GuideSection>
