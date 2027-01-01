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

Only potions are split by dose, because they can be poured from one vial to another. They are the
items made with Herblore, and those whose version on the wiki is a dose, like "3 dose". Charges on
jewellery can't be moved, so a Games necklace(1) isn't counted as an eighth of a Games necklace(8).

`src/lib/helpers/wiki-recipe-output.ts` works the amount out during an import, and
`src/lib/helpers/recipe-output.ts` reads it. A recipe with no amount counts as making one.

Every figure on the site is per item. Costs and XP are divided by `outputAmount`, and what a GE buy
limit allows is multiplied by it. The item page's ingredient table is the exception: it lists one go,
and says how many that makes.

## Filling in recipes that are already stored

A full import stores the amounts as it goes. To add them to stored recipes without changing anything
else about them:

```sh
bun run promote-db -- --outputs-only                                # report only, writes nothing
bun run promote-db -- --outputs-only --apply                        # fill in osrsbox-dev
bun run promote-db -- --outputs-only --only=prod --apply --promote  # copy the amounts to prod
```

The first two read the wiki page of every item with a recipe that has no amount yet, so expect each to
take a while. The report is optional: the second command backs up every recipe on `osrsbox-dev` before it
writes. If it stops partway or can't read some pages, it exits with an error. Run it again and it only
reads what is still missing.

The third backs up every recipe on prod, then copies the amounts across and touches nothing else, so prod
keeps its own prices, item edits and cached pages. It doesn't read the wiki, and running it twice changes
nothing the second time. Without `--outputs-only`, `--only=prod` runs `copy-osrsbox-db.ts` instead, which
replaces every collection in prod with dev's.

Each backup prints the `restore-creation-specs` command that puts it back. Restoring returns every recipe in
the backup to how it was then, so it also undoes recipe edits made since.

Recipes it can't match to one on the wiki are logged and go on counting as making one. The homepage and
guides are cached for up to an hour, so they can show the old figures for that long.
