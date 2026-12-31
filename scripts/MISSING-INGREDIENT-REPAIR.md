# Recipes that lack an ingredient

## The problem

The importer looks ingredients up by name. When the game renames an item, the wiki has the new name
and our item data the old one, so the ingredient wasn't found. The importer left it out and stored the
rest of the recipe, which then cost too little.

17 stored recipes were found this way on 30 December 2026:

| Recipes                                    | Missing ingredient     | Its name in our data |
| ------------------------------------------ | ---------------------- | -------------------- |
| 8 javelins, bronze to dragon and amethyst  | Javelin tips           | Javelin tips, by now |
| Extended anti-venom+, all 4 doses          | Araxyte venom sac      | Araxyte venom sack   |
| Fish food, Guam in a box, Seaweed in a box | Empty fish food box    | An empty box         |
| Goat horn dust                             | Goat horn              | Desert goat horn     |
| Raw fishcake                               | Ground giant crab meat | Ground crab meat     |

## The fix

An item keeps its number when it's renamed, and the wiki lists the number of every item. So:

- **The importer** looks up an ingredient it can't find by name by its item number. What it still can't
  match, it lists as the last thing it prints, with the items whose recipes take it.
- **`repair-missing-ingredients`** compares every stored recipe with the wiki's and adds what's missing.
  It changes only the ingredients of those recipes and, where the added ones make a difference, the skill
  levels stored with a recipe.

A renamed item needs no entry in `item-renames.ts` for this. That list is still what gives an item its
new name and page.

## Running the repair

```sh
bun run repair-missing-ingredients -- --db=osrsbox-dev            # lists what it would add
bun run repair-missing-ingredients -- --db=osrsbox-dev --apply    # adds it
```

It reads the wiki in a handful of requests, so it takes seconds, not the hours of a full import. Before
writing, it saves the recipes it's about to change and prints the command that puts them back. If the wiki
can't be read it stops before touching anything, and any failure ends with exit code 1. Running it again
changes nothing.

Run it on `osrsbox-dev` first, then on `osrsbox-prod`.

## What it leaves alone

It lists these, and doesn't change them:

- **Ingredients our data doesn't have.** Gryphon and Stymphike feathers are newer than our item data, so
  the arrow and dart recipes that take them stay without. Those items show their first recipe, which uses
  plain feathers and is complete.
- **Recipes that could be more than one on the wiki.** It doesn't guess.
- **Recipes that match nothing on the wiki.** It only counts them.
