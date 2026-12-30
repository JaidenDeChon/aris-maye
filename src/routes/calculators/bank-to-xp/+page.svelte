<script lang="ts">
    import { onMount } from 'svelte';
    import { resolve } from '$app/paths';
    import SeoHead from '#lib/components/global/seo-head.svelte';
    import BankPlanSkeleton from '#lib/components/calculators/bank-plan-skeleton.svelte';
    import BankPlanSteps from '#lib/components/calculators/bank-plan-steps.svelte';
    import BankPlanSummary from '#lib/components/calculators/bank-plan-summary.svelte';
    import RelatedCalculators from '#lib/components/calculators/related-calculators.svelte';
    import CharacterStatsDialogButton from '#lib/components/dialogs/character-stats-dialog.svelte';
    import EditCharacterDialog from '#lib/components/dialogs/edit-character-dialog.svelte';
    import GuideHeader from '#lib/components/guides/guide-header.svelte';
    import GuideSection from '#lib/components/guides/guide-section.svelte';
    import { Button } from '#lib/components/ui/button/index.ts';
    import { DEFAULT_COST_LIMIT, MAX_PLANNER_SUPPLIES } from '#lib/constants/bank-planner.ts';
    import {
        canMake,
        formatXp,
        isBankRecipes,
        itemsById,
        planBank,
        trainableSkills,
    } from '#lib/helpers/bank-planner.ts';
    import { formatGpShort, skillLabel } from '#lib/helpers/homepage.ts';
    import type { BankRecipes } from '#lib/models/bank-planner.ts';
    import { bankToXpSeo } from '#lib/seo/calculator-seo.ts';
    import { bankItemsStore, getSuppliesForCharacter } from '#lib/stores/bank-items-store.ts';
    import { activeIsIronman, getActiveProfile, getCharacters } from '#lib/stores/character-store.svelte.ts';

    // Characters and their supplies are saved in the browser, so the server can only render the
    // parts of the page that are the same for everyone.
    let mounted = $state(false);
    onMount(() => (mounted = true));

    const character = $derived(mounted ? getActiveProfile() : undefined);
    const hasCharacters = $derived(mounted && getCharacters().length > 0);
    const ironman = $derived(mounted && activeIsIronman());
    const levels = $derived<Record<string, number>>(character?.skillLevels ?? {});
    const supplies = $derived(
        new Map(
            (character ? getSuppliesForCharacter($bankItemsStore, character.id) : [])
                .map(({ id, quantity }) => [Number(id), Math.floor(Number(quantity))] as const)
                .filter(([, quantity]) => quantity > 0)
                .slice(0, MAX_PLANNER_SUPPLIES),
        ),
    );

    // The recipes depend on which supplies there are and how they're valued, not on how many, so
    // changing a quantity plans again without asking the server.
    const query = $derived.by(() => {
        if (!supplies.size) return null;
        const ids = [...supplies.keys()].sort((a, b) => a - b).map((id) => `id=${id}`);
        return [...ids, ...(ironman ? ['ironman=1'] : [])].join('&');
    });
    let loaded = $state.raw<{ query: string; data: BankRecipes } | null>(null);
    let failedQuery = $state<string | null>(null);
    let attempt = $state(0);

    $effect(() => {
        void attempt;
        if (!query || loaded?.query === query) return;
        const requested = query;
        const controller = new AbortController();
        failedQuery = null;
        fetch(`/api/bank-recipes?${requested}`, { signal: controller.signal })
            .then(async (response) => {
                if (!response.ok) throw new Error(`Status ${response.status}`);
                const recipes: unknown = await response.json();
                if (!isBankRecipes(recipes)) throw new Error("The answer wasn't a list of recipes");
                loaded = { query: requested, data: recipes };
            })
            .catch((error) => {
                if (controller.signal.aborted) return;
                console.error('Failed to load recipes for the bank plan', error);
                failedQuery = requested;
            });
        return () => controller.abort();
    });

    const data = $derived(loaded && loaded.query === query ? loaded.data : null);
    const failed = $derived(query !== null && failedQuery === query);
    const items = $derived(itemsById(data?.items ?? []));
    const skills = $derived(data ? trainableSkills(data, levels) : []);

    let chosenSkill = $state<string | null>(null);
    // A skill chosen for one bank may not be trainable with the next.
    const skill = $derived(chosenSkill !== null && skills.includes(chosenSkill) ? chosenSkill : null);
    let costLimit = $state<number>(DEFAULT_COST_LIMIT);
    const plan = $derived(data ? planBank({ supplies, data, levels, skill, costLimit }) : null);

    const emptyPlan = $derived.by(() => {
        if (!data || plan?.steps.length) return '';
        if (planBank({ supplies, data, levels, skill }).steps.length) {
            return `Everything these supplies make costs more than ${costLimit} gp per XP. Raise the limit to see it.`;
        }
        const locked = data.recipes.some((recipe) => recipe.xp.length > 0 && !canMake(recipe, levels));
        return locked
            ? `${character?.name} doesn't have the levels, or enough of each supply, to make anything for XP yet.`
            : "These supplies don't make anything that gives XP on their own. Add what they're usually combined with.";
    });

    const namesOf = (ids: number[]) =>
        ids
            .map((id) => items.get(id)?.name)
            .filter(Boolean)
            .join(', ');

    const status = $derived.by(() => {
        if (failed) return '';
        if (query && !plan) return 'Loading your plan…';
        if (!plan) return '';
        if (!plan.steps.length) return emptyPlan;
        const focus = skill === null ? 'XP' : `${skillLabel(skill)} XP`;
        const total = skill === null ? plan.totalXp : (plan.xp.find((xp) => xp.skill === skill)?.amount ?? 0);
        return `${formatXp(total)} ${focus} from ${plan.steps.length} ${plan.steps.length === 1 ? 'step' : 'steps'}, ${formatGpShort(plan.gp, true)} gp.`;
    });

    let editing = $state(false);
</script>

<SeoHead seo={bankToXpSeo} />

<GuideHeader
    title="Bank to XP planner"
    answer="Find out what to make with the supplies you already have, how much XP you'd get, and what it does to your gp."
/>

<p class="sr-only" role="status">{status}</p>

{#if !mounted}
    <BankPlanSkeleton />
{:else if !character}
    <div class="flex flex-col items-start gap-4 rounded-md border border-dashed p-6">
        {#if hasCharacters}
            <p class="text-sm text-muted-foreground">
                Choose a character to plan with. Their levels and supplies decide what they can make.
            </p>
            <Button href={resolve('my-character')}>Choose a character</Button>
        {:else}
            <p class="text-sm text-muted-foreground">
                Add your character first, then the supplies in your bank. Your levels decide what you can make.
            </p>
            <CharacterStatsDialogButton>
                {#snippet trigger()}Add a character{/snippet}
            </CharacterStatsDialogButton>
        {/if}
    </div>
{:else}
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/30 p-4">
        <p class="text-sm">
            Planning for <span class="font-semibold">{character.name}</span>
            <span class="text-muted-foreground">
                with {supplies.size}
                {supplies.size === 1 ? 'supply' : 'supplies'}
            </span>
        </p>
        <Button variant={supplies.size ? 'outline' : 'default'} onclick={() => (editing = true)}>
            {supplies.size ? 'Edit supplies' : 'Add supplies'}
        </Button>
    </div>

    {#if !supplies.size}
        <p class="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            No supplies yet. Add what's in your bank, and the plan shows up here.
        </p>
    {:else if failed}
        <div class="flex flex-col items-start gap-4 rounded-md border border-dashed p-6">
            <p class="text-sm text-destructive" role="alert">Couldn't load recipes for your supplies.</p>
            <Button variant="outline" onclick={() => attempt++}>Try again</Button>
        </div>
    {:else if !plan}
        <BankPlanSkeleton />
    {:else}
        {#if plan.steps.length}
            <BankPlanSummary {plan} supplyCount={supplies.size} {levels} {ironman} />
        {/if}
        <BankPlanSteps
            {plan}
            {items}
            {skills}
            {skill}
            onSkillChange={(next) => (chosenSkill = next)}
            {costLimit}
            onCostLimitChange={(next) => (costLimit = next)}
            empty={emptyPlan}
        />
        {#if plan.steps.length && plan.unused.length}
            <GuideSection
                title="Not used"
                blurb="Supplies that don't go with the rest, or that cost too much for the XP they'd give."
            >
                <ul role="list" class="flex flex-wrap gap-2 text-sm">
                    {#each plan.unused as { id, amount } (id)}
                        <li class="rounded-md border bg-muted/30 px-3 py-2">
                            {amount.toLocaleString('en-US')} × {items.get(id)?.name ?? 'Unknown item'}
                        </li>
                    {/each}
                </ul>
            </GuideSection>
        {/if}
    {/if}

    <EditCharacterDialog character={editing ? character : null} startOn="supplies" onclose={() => (editing = false)} />
{/if}

<GuideSection title="What these numbers assume">
    <ul class="flex max-w-prose list-disc flex-col gap-1 pl-5 text-sm">
        <li>
            Each supply is only spent once. When several recipes want the same one, the plan shares it out for the most
            XP, and things made in one step can be used in the next.
        </li>
        {#if costLimit !== Infinity}
            <li>
                XP that would cost more than {costLimit} gp each is left out, so the total can be lower than the most your
                bank could give. You can change that limit above the steps.
            </li>
        {/if}
        <li>Your levels stay as they are now, with no boosts, even if the XP would level you up.</li>
        <li>You have the tools and any quests a recipe needs, and nothing burns or fails.</li>
        <li>
            Mixing makes 3-dose potions, or 4-dose for antidote+ and antidote++. Lucky extra doses from an amulet of
            chemistry aren't counted.
        </li>
        <li>Only making things counts. Burying bones, burning logs and casting on enemies aren't included.</li>
        {#if ironman}
            <li>
                GP compares what you'd make with the supplies it uses. Each is worth its high alch value after the
                nature rune, or the first price at the best shop if that's more.
            </li>
        {:else}
            <li>
                GP compares selling what you'd make with selling the supplies as they are, both on the Grand Exchange
                after tax. Turn on Ironman mode to use alch and shop values instead.
            </li>
        {/if}
        <li>Fees, like a sawmill's or a tanner's, come out of your gp. You don't need coins in your supplies.</li>
        <li>
            Arrows, bolts, cannonballs and the like count the whole batch each recipe makes. If a rarer batch isn't in
            our data, it counts as one, so its gp looks lower than it is.
        </li>
        {#if plan?.unpriced.length}
            <li>These have no price, so they count as 0 gp: {namesOf(plan.unpriced)}.</li>
        {/if}
    </ul>
</GuideSection>

<RelatedCalculators current="bank-to-xp" />
