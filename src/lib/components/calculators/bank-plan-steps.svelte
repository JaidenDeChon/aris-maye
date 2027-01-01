<script lang="ts">
    import CalculatorItemCell from '#lib/components/calculators/calculator-item-cell.svelte';
    import GuideSection from '#lib/components/guides/guide-section.svelte';
    import GuideTable from '#lib/components/guides/guide-table.svelte';
    import * as Select from '#lib/components/ui/select/index.ts';
    import * as Table from '#lib/components/ui/table/index.ts';
    import { COST_LIMITS } from '#lib/constants/bank-planner.ts';
    import { costLimitLabel, formatXp, sortSteps, type StepSort } from '#lib/helpers/bank-planner.ts';
    import { formatWithCommas } from '#lib/helpers/format-number.ts';
    import { formatGpShort, gpTone, skillIcon, skillLabel } from '#lib/helpers/homepage.ts';
    import type { BankPlan, PlannerItem, PlanStep } from '#lib/models/bank-planner.ts';

    /** What to make, step by step, with the skill and cost filters and the sort order. */
    interface BankPlanStepsProps {
        plan: BankPlan;
        items: Map<number, PlannerItem>;
        /** The skills the player's supplies can train. */
        skills: string[];
        /** The one skill being planned for, or null for all of them. */
        skill: string | null;
        onSkillChange: (skill: string | null) => void;
        /** The most gp to give up for each XP. */
        costLimit: number;
        onCostLimitChange: (costLimit: number) => void;
        /** Why there are no steps, when there are none. */
        empty: string;
    }

    const { plan, items, skills, skill, onSkillChange, costLimit, onCostLimitChange, empty }: BankPlanStepsProps =
        $props();

    // Select needs a string for every choice, so "every skill" gets one of its own.
    const ALL_SKILLS = 'all';
    const SORTS: { value: StepSort; label: string }[] = [
        { value: 'order', label: 'Making order' },
        { value: 'xp', label: 'Most XP' },
        { value: 'gp', label: 'Best for gp' },
    ];

    const GP_CLASSES = { positive: 'text-positive', negative: 'text-negative', neutral: '' };

    let sort = $state<StepSort>('order');
    const steps = $derived(sortSteps(plan.steps, sort));
    const sortLabel = $derived(SORTS.find((option) => option.value === sort)?.label);
    const filterLabel = $derived(skill === null ? 'All skills' : skillLabel(skill));

    // Both are about as long as each other, so picking a cost never moves the dropdowns to another row.
    const blurb = $derived(
        `The mix that gets the most XP ${costLimit === Infinity ? 'out of your supplies' : 'within your cost limit'}.`,
    );

    const nameOf = (id: number) => items.get(id)?.name ?? 'Unknown item';

    function usesText(step: PlanStep): string {
        const uses = step.uses.map(({ id, amount }) => `${formatWithCommas(amount)} × ${nameOf(id)}`);
        if (step.fee > 0) uses.push(`${formatWithCommas(step.fee)} gp`);
        return uses.join(', ');
    }
</script>

<GuideSection title="What to make" {blurb}>
    {#snippet actions()}
        <div class="ml-auto grid w-full max-w-xl grid-cols-2 gap-2 sm:grid-cols-3">
            <div class="col-span-2 min-w-0 sm:col-span-1">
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
            <div class="min-w-0">
                <Select.Root
                    type="single"
                    value={String(costLimit)}
                    onValueChange={(value) => onCostLimitChange(Number(value))}
                >
                    <Select.Trigger aria-label="Cost: {costLimitLabel(costLimit)}">
                        {costLimitLabel(costLimit)}
                    </Select.Trigger>
                    <Select.Content>
                        {#each COST_LIMITS as option (option)}
                            <Select.Item value={String(option)}>{costLimitLabel(option)}</Select.Item>
                        {/each}
                    </Select.Content>
                </Select.Root>
            </div>
            <div class="min-w-0">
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
                <Table.Cell class="text-right tabular-nums">{formatWithCommas(step.made)}</Table.Cell>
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
                <Table.Cell class="text-right tabular-nums {GP_CLASSES[gpTone(step.gp)]}">
                    {formatGpShort(step.gp, true)}
                </Table.Cell>
                <Table.Cell class="min-w-56 text-muted-foreground">{usesText(step)}</Table.Cell>
            </Table.Row>
        {/each}
    </GuideTable>
</GuideSection>
