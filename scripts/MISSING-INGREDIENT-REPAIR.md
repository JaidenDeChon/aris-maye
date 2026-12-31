# Recipes that lack an ingredient

## The problem

The importer looks ingredients up by name. When the game renames an item, the wiki has the new name
and our item data the old one, so the ingredient wasn't found. The importer left it out and stored the
rest of the recipe, which then cost too little. An ingredient that's newer than our item data had the same
effect.

A run on real wiki pages on 31 December 2026 found 36 items with such a recipe. Most of their
ingredients are ones we have under an older or longer name:

| Items                                                  | Missing ingredient       | Its name in our data           |
| ------------------------------------------------------ | ------------------------ | ------------------------------ |
| 8 javelins, bronze to dragon and amethyst              | Javelin tips             | Javelin tips, by now           |
| Extended anti-venom+, all 4 doses                      | Araxyte venom sac        | Araxyte venom sack             |
| Fish food, Guam in a box, Seaweed in a box             | Empty fish food box      | An empty box                   |
| Goat horn dust                                         | Goat horn                | Desert goat horn               |
| Raw fishcake                                           | Ground giant crab meat   | Ground crab meat               |
| Burnt crab meat                                        | Giant crab meat          | Crab meat                      |
| Candle lantern, all 4 versions, made with a lit candle | Lit candle               | Lit candle, by now             |
| Granite cannonball                                     | Steel cannonball         | Steel cannonball, by now       |
| Dragon key                                             | Its 4 pieces             | All named the same             |
| Overload (-) and (+), all 4 doses                      | Elder, twisted and kodai | With a dose, as (-)(4)         |
| Ivandis flail, Blisterwood flail                       | Rod of Ivandis           | With charges, as (10)          |
| Curator's medallion                                    | Digsite pendant          | With charges, as (5)           |
| Blade of saeldor (c)                                   | The blade it recolours   | With its clan, as (c) (Amlodd) |

### XP cut off at a comma

The importer also stopped reading XP at the first comma, so a recipe that gives 2,000 XP was stored with 2.
In the same run that was 113 items, 18 of them on the Grand Exchange, such as Dragonfire shield, Chromium
ingot and the Torva armour. Most of the others are built in a house or made from crystal.

## The fix

The importer now reads "2,000" as two thousand. The wiki's list of recipes has the number without a comma, so
`repair-missing-ingredients` corrects a stored amount when it's exactly what comes before the comma, and
leaves any other difference alone.

For ingredients, an item keeps its number when it's renamed, and the wiki lists the number of every item. So:

- **The importer** looks up an ingredient it can't find by name by its item number. What it still can't
  match, it lists as the last thing it prints, with the items whose recipes take it. It also keeps the
  name and amount on the recipe, as `missingIngredients`.
- **`repair-missing-ingredients`** compares every stored recipe with those on the item's own wiki page and
  adds what's missing. Another page can have an item of the same name: a flat-packed cape rack takes only
  planks and gold leaf, while the built one takes a lesser cape rack too.
  An ingredient our data doesn't have goes in `missingIngredients`, as in the importer, and comes out again
  once our data has it. The repair changes only those two lists, XP that was cut off and, where an added
  ingredient makes a difference, the skill levels stored with a recipe.
- **The site** treats what a recipe costs as unknown while `missingIngredients` holds anything, so it shows
  no profit for it. The item page lists the missing ingredient with no price.

A renamed item needs no entry in `item-renames.ts` for this. That list is still what gives an item its
new name and page.

## Running the repair

```sh
bun run repair-missing-ingredients -- --db=osrsbox-dev            # lists what it would change
bun run repair-missing-ingredients -- --db=osrsbox-dev --apply    # changes it
```

It reads the wiki in a handful of requests, so it takes seconds, not the hours of a full import. Before
writing, it saves the recipes it's about to change and prints the command that puts them back. If the wiki
can't be read it stops before touching anything, and any failure ends with exit code 1. Running it again
changes nothing.

Run it on `osrsbox-dev` first, then on `osrsbox-prod`.

## Ingredients our data doesn't have

On the Grand Exchange two items show an unknown profit because of one: the Vial of blood, for its blood
sacs, and the Amulet of rancour, for its etched araxyte fang. The new feathers are missing too, but the
arrows, bolts and darts that take them show their first recipe, which uses plain feathers and is complete.

Most of the others are untradeable. Imbued rings, masks and amulets take Nightmare Zone points or Zeal
Tokens, which aren't items, so their cost stays unknown.

Some recipes lack an ingredient and could be any of several on the wiki, such as a dart made with one of
three new feathers. When it lacks something whichever it is, the repair keeps the name of one of them. That
is enough to know the cost is unknown.

## What it leaves alone

- **Recipes that could be complete, or could be one that isn't.** It lists them and doesn't guess.
- **Recipes that match nothing on the wiki.** It only counts them.

It goes before `repair-half-made-recipes`, which tells recipes apart by their XP among other things.
