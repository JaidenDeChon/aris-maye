# Recipes for the half-made version of an item

## The problem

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

## The fix

`src/lib/helpers/own-recipes.ts` tells the recipes on a page that make the item from those that don't, by
what the wiki says each one makes:

- **Another version or item:** left out.
- **Another dose of the same potion:** left out when the page has the same recipe for this dose, and kept
  otherwise, since it can be poured into this one.
- **No recipe names the item:** all are kept. The wiki may call it something else.

A recipe that starts from a half-made version goes after one from scratch, because a half-made version often
has no price.

- **The importer** uses it, so a full import no longer stores the wrong recipes.
- **`repair-half-made-recipes`** removes the ones already stored. It also works out the stored skill levels
  again for the items those recipes made a difference to, such as what's made from an empty fishbowl.

## Running the repair

```sh
bun run repair-half-made-recipes -- --db=osrsbox-dev            # lists what it would remove
bun run repair-half-made-recipes -- --db=osrsbox-dev --apply    # removes it
```

It reads the wiki page of every item with more than one recipe, about 530 pages, so each run takes several
minutes. It writes only after it has read them all: if a page can't be read, it stops with exit code 1 and
nothing is changed. Before writing, it saves the recipes it's about to change and prints the command that
puts them back. Running it again changes nothing.

It never leaves an item with no recipe. An item with none it knows to be right is listed and left alone.

Run it on `osrsbox-dev` first, then on `osrsbox-prod`. It can run before or after `repair-missing-ingredients`
and the `--outputs-only` fill-in, but goes best between them: a recipe that still lacks an ingredient doesn't
match the wiki's, so it wouldn't be recognised.
