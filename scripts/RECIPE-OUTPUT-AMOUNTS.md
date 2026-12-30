# How many items a recipe makes

## The problem

A recipe's ingredients and XP are for one go, and one go can make several items: 15 headless arrows
and 15 arrowtips make 15 arrows. `creationSpecs` didn't store that, so the site took the cost of 15
arrows off the price of one. Every dose of a potion had the same recipe, so a Prayer potion(4) looked
like it came from the ingredients for a 3-dose one.

The wiki does say what each recipe makes. `osrs-wiki-creation.ts` was already reading it, and
`populate-ingredients.ts` left it out of what it saved.

## What's stored now

Each entry in `creationSpecs` has an `outputAmount`: how many of **this** item one go makes.

| Item             | The wiki's recipe makes | `outputAmount` |
| ---------------- | ----------------------- | -------------- |
| Bronze arrow     | 15 Bronze arrow         | 15             |
| Prayer potion(3) | 1 Prayer potion(3)      | 1              |
| Prayer potion(4) | 1 Prayer potion(3)      | 0.75           |
| Prayer potion(1) | 1 Prayer potion(3)      | 3              |

Only Herblore items are split by dose, because potions can be poured from one vial to another.
Charges on jewellery can't, so a Games necklace(1) isn't counted as an eighth of a Games necklace(8).

`src/lib/helpers/wiki-recipe-output.ts` works the amount out during an import, and
`src/lib/helpers/recipe-output.ts` reads it. A recipe with no amount counts as making one.

Every figure on the site is per item. Costs and XP are divided by `outputAmount`, and what a GE buy
limit allows is multiplied by it. The item page's ingredient table is the exception: it lists one go,
and says how many that makes.

## Filling in recipes that are already stored

A full import stores the amounts as it goes. To add them to stored recipes without changing anything
else about them:

```sh
bun run promote-db -- --outputs-only                    # report only, writes nothing
bun run promote-db -- --outputs-only --apply            # fill in osrsbox-dev
bun run promote-db -- --only=prod,prices --apply --promote   # copy osrsbox-dev to prod
```

The first two read the wiki page of every item that has a recipe, so expect each to take a while. It
backs up every recipe first. If it stops partway, add `--resume-from=<id>` with the last id it logged.

Recipes it can't match to one on the wiki are logged and go on counting as making one.
