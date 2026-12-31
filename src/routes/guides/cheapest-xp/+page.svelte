<script lang="ts">
    import { resolve } from '$app/paths';
    import SeoHead from '#lib/components/global/seo-head.svelte';
    import GuideHeader from '#lib/components/guides/guide-header.svelte';
    import GuideItemCell from '#lib/components/guides/guide-item-cell.svelte';
    import GuideSection from '#lib/components/guides/guide-section.svelte';
    import GuideTable from '#lib/components/guides/guide-table.svelte';
    import RelatedGuides from '#lib/components/guides/related-guides.svelte';
    import XpCostCell from '#lib/components/guides/xp-cost-cell.svelte';
    import XpPerXpCell from '#lib/components/guides/xp-per-xp-cell.svelte';
    import * as Table from '#lib/components/ui/table/index.ts';
    import { formatAmount } from '#lib/helpers/format-number.ts';
    import { cheapestPerSkill } from '#lib/helpers/guides.ts';
    import { skillIcon, skillLabel } from '#lib/helpers/homepage.ts';
    import { cheapestXpSeo } from '#lib/seo/guide-seo.ts';

    const { data } = $props();
    const rows = $derived(cheapestPerSkill(data.guide));
</script>

<SeoHead seo={cheapestXpSeo} />

<GuideHeader
    title="Cheapest XP"
    answer="The cheapest thing to make for XP in each production skill, priced from the Grand Exchange. Pick a skill to see the cheapest methods at every level."
    computedAt={data.guide.computedAt}
/>

<GuideSection
    title="Cheapest method per skill"
    blurb="Cheapest at any level, so some of these need a high level to make."
>
    <GuideTable rowCount={rows.length} empty="No XP methods have prices right now." caption="Cheapest XP per skill">
        {#snippet head()}
            <Table.Head scope="col">Skill</Table.Head>
            <Table.Head scope="col">Make</Table.Head>
            <Table.Head scope="col" class="text-right">Level</Table.Head>
            <Table.Head scope="col" class="text-right">XP each</Table.Head>
            <Table.Head scope="col" class="text-right">Cost each</Table.Head>
            <Table.Head scope="col" class="text-right">GP per XP</Table.Head>
        {/snippet}
        {#each rows as { skill, method } (skill)}
            <Table.Row>
                <Table.Cell>
                    <a
                        href={resolve('/guides/cheapest-xp/[skill=xpSkill]', { skill })}
                        class="flex items-center gap-2 font-medium whitespace-nowrap hover:text-brand hover:underline"
                    >
                        <img src={skillIcon(skill)} alt="" class="h-4 w-4" />
                        {skillLabel(skill)}
                    </a>
                </Table.Cell>
                <Table.Cell><GuideItemCell item={method.item} /></Table.Cell>
                <Table.Cell class="text-right tabular-nums">{method.level}</Table.Cell>
                <Table.Cell class="text-right tabular-nums">{formatAmount(method.xp)}</Table.Cell>
                <Table.Cell class="text-right tabular-nums"><XpCostCell {method} /></Table.Cell>
                <Table.Cell class="text-right font-semibold tabular-nums"><XpPerXpCell {method} /></Table.Cell>
            </Table.Row>
        {/each}
    </GuideTable>
</GuideSection>

<RelatedGuides current="cheapest-xp" />
