<script lang="ts">
    import StatTile from '#lib/components/global/stat-tile.svelte';
    import { formatGpShort, gpTone, skillIcon, skillLabel } from '#lib/helpers/homepage.ts';
    import { formatXp } from '#lib/helpers/bank-planner.ts';
    import { formatWithCommas } from '#lib/helpers/format-number.ts';
    import { levelForXp, xpForLevel } from '#lib/helpers/xp-table.ts';
    import type { BankPlan } from '#lib/models/bank-planner.ts';

    /** The plan's headline figures: total XP, what it does to the player's gp, and XP in each skill. */
    interface BankPlanSummaryProps {
        plan: BankPlan;
        supplyCount: number;
        levels: Record<string, number>;
        ironman: boolean;
    }

    const { plan, supplyCount, levels, ironman }: BankPlanSummaryProps = $props();

    const gpHint = $derived.by(() => {
        const result = ironman ? "What you'd make is worth" : "What you'd make sells for";
        if (plan.gp === 0) return `${result} the same as the supplies it uses`;
        return `${result} ${plan.gp > 0 ? 'more' : 'less'} than the supplies it uses`;
    });

    /**
     * Where the XP takes a skill. Characters store levels rather than exact XP, so this counts from
     * the start of the level: the player gets at least this far.
     */
    function levelChange(skill: string, gained: number): string {
        const from = levels[skill] ?? 1;
        const to = levelForXp(xpForLevel(from) + gained);
        return to > from ? `Level ${from} to at least ${to}` : `Level ${from}`;
    }
</script>

<section class="flex min-w-0 flex-col gap-3" aria-label="What your supplies are worth in XP">
    <div class="grid gap-3 sm:grid-cols-3">
        <StatTile label="Total XP" value={formatXp(plan.totalXp)} hint="Across every step below" />
        <StatTile
            label={plan.gp < 0 ? 'Cost in gp' : 'Gain in gp'}
            value={formatGpShort(plan.gp, true)}
            hint={gpHint}
            tone={gpTone(plan.gp)}
        />
        <StatTile
            label="Supplies used"
            value="{formatWithCommas(plan.suppliesUsed)} of {formatWithCommas(supplyCount)}"
            hint="Used at least in part"
        />
    </div>
    <ul role="list" class="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="XP in each skill">
        {#each plan.xp as { skill, amount } (skill)}
            <li>
                <StatTile label={skillLabel(skill)} value="{formatXp(amount)} XP" hint={levelChange(skill, amount)}>
                    {#snippet icon()}
                        <img src={skillIcon(skill)} alt="" class="max-h-5 max-w-5" />
                    {/snippet}
                </StatTile>
            </li>
        {/each}
    </ul>
</section>
