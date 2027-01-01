# Recipes that make something other than their item

## The problem

### A half-made version of the item

Some wiki pages explain an item one step at a time. Sanfew serum's page has a recipe for each of its two
mixtures, then the one that turns the second mixture into the serum, then one from scratch, all four times
over for the four doses. The importer stored all 16 on every dose. The site shows an item's first recipe, so
a Sanfew serum(4) looked like it took a Super restore(1) and unicorn horn dust: no snake weed, no nail beast
nails, and a quarter of the super restore.

The recipes saved from the real wiki on 31 December 2026 show 15 items like that, besides hidden copies:

| Item                                     | Recipes removed           | First recipe afterwards                |
| ---------------------------------------- | ------------------------- | -------------------------------------- |
| Sanfew serum, all 4 doses                | Mixtures, and other doses | From a super restore of the same dose  |
| Bottled dragonbreath                     | The unpowered one         | From the unpowered one                 |
| Empty fishbowl                           | The one with seaweed      | The same as before                     |
| Fishbowl (water)                         | The empty one             | From the empty one                     |
| Mixed chemicals (step 2)                 | Step 1                    | From step 1, with ground charcoal      |
| Barrel bomb (fused)                      | The unfused one           | From the unfused one, with cloth       |
| Apple, white tree and crystal seedlings¹ | The unwatered one         | From the unwatered one                 |
| Enchanted lyre(2), (3) and (4)           | Other charges             | From the fish that gives those charges |

¹ The watered ones.

The untradeable Last Man Standing copies of Sanfew serum and Stamina potion had the same mistake.

### Another item of the same name

The game has several items called Dragon key. One is made from four key pieces, and its wiki page is "Dragon
key". The other can't be obtained, and has a page of its own, "Dragon key (unobtainable item)", with no
recipe on it. The importer then looked the item up by its name, and stored the first one's recipe on it.

A rename does the same. "Burnt crab meat", item 7520, is "Burnt giant crab meat" on the wiki now, and the
old name is a newer item's, made from other meat.

In the same saved recipes, 142 untradeable items have one, besides hidden copies. Most are copies for one
minigame or quest, such as the Last Man Standing potions. No item on the Grand Exchange has one.

- **136 can't be made**, going by their own pages, and end up with no recipe.
- **5 have a recipe of their own**, which replaces the other: Ugthanki kebab (bad), Cooked chicken (undead),
  Cooked meat (undead), Mystic steam staff (or) and Mystic lava staff (or).
- **Burnt crab meat** had both, and keeps its own.

### XP cut off at a comma

The importer stopped reading XP at the first comma, so 2,000 XP was stored as 2.
`repair-missing-ingredients` corrects that by the wiki's list of recipes, as
`scripts/MISSING-INGREDIENT-REPAIR.md` says. Some recipes aren't in that list, only on a page: flat-packed
furniture, and the total of what furniture takes when it's built in steps. This repair reads those pages, so
it corrects them.

## The fix

### Another item of the same name

The wiki's item table lists the page each item number is on. `splitLookupTitles` in
`scripts/osrs-wiki-bucket.ts` uses it to put an item's own page first, whatever our data calls it, and to
tell a title that's about another item. The importer takes no recipe from those.

A title that no item goes by is still tried. A flat-packed Oak lectern has a page without a recipe, and is
made from the same planks as the lectern on "Oak lectern", which is furniture and has no item number.

### A half-made version

`src/lib/helpers/own-recipes.ts` tells the recipes on a page that make the item from those that don't, by
what the wiki says each one makes:

- **Another version or item:** left out.
- **Another dose of the same potion:** left out when the page has the same recipe for this dose, and kept
  otherwise, since it can be poured into this one.
- **No recipe names the item:** all are kept. The wiki may call it something else.

A recipe that starts from a half-made version goes after one from scratch, because a half-made version often
has no price.

### Both

- **The importer** no longer stores these recipes, and a full import clears the ones an item that can't be
  made still has.
- **`repair-half-made-recipes`** removes the ones already stored. It also works out the stored skill levels
  again for the items those recipes made a difference to, such as what's made from an empty fishbowl.

## Running the repair

```sh
bun run repair-half-made-recipes -- --db=osrsbox-dev            # lists what it would remove
bun run repair-half-made-recipes -- --db=osrsbox-dev --apply    # removes it
```

It reads the wiki page of every item that has several recipes, shares its name with another item, or isn't
in the wiki's list of recipes. That's about 1,200 pages, so each run takes ten minutes or more. It writes
only after it has read them all: if a page can't be read, it stops with exit code 1 and nothing is changed.
Before writing, it saves the recipes it's about to change and prints the command that puts them back.
Running it again changes nothing.

It leaves an item with no recipe only when the item's own page has none and another item of the same name has
one. Otherwise, an item with none it knows to be right is listed and left alone.

Run it on `osrsbox-dev` first, then on `osrsbox-prod`. It goes after `repair-missing-ingredients`, since a
recipe that still lacks an ingredient or has its XP cut off doesn't match the wiki's and wouldn't be
recognised, and before the `--outputs-only` fill-in.
