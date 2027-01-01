# Django

SvelteKit application for Old School RuneScape skilling and Grand Exchange browsing. Developed primarily with [Bun](https://bun.sh/) as the runtime.

## Project overview

- Full-stack SvelteKit application
- Uses tailwind + [shadcn-svelte](https://www.shadcn-svelte.com) component library
- Powered by:
    - Price data derived from [OSRS Wiki GE Prices](https://prices.runescape.wiki/osrs)
    - Item data derived from
        - [OSRSDeboxed-DB](https://github.com/0xNeffarion/osrsreboxed-db)
        - [OSRS Wiki](https://oldschool.runescape.wiki)
    - 3D models, textures and animations for the 3D Dressing Room from the live game cache, via the [OpenRS2 Archive](https://archive.openrs2.org)
    - Colour matches in the 3D Dressing Room from [scape.fashion](https://scape.fashion)'s API

## Key feature areas

- **Item browsing UI**: `src/lib/components/items/game-items-page.svelte` handles filtering, pagination, skill-based availability, fetches `/api/game-items`, and renders cards with pagination controls.
- **Data/services**: `src/lib/services/` wraps external APIs (e.g., OSRS wiki) and persistence layers for item data/pricing, including `grand-exchange-api-service.ts` for cached price and timeseries fetches.
- **State & preferences**: Svelte stores in `src/lib/stores/` persist character profiles, favorites/hidden flags, and item-page filters across sessions. A character's supplies can be filled in by pasting a bank from RuneLite's Bank Memory plugin (`src/lib/helpers/bank-memory.ts`), all in the browser.
- **Transmog Dressing Room**: `/transmog-dressing-room` lets you try on any wearable item in 3D. The data in `static/transmog/` is generated, not committed: the build downloads the newest game cache from OpenRS2 and decodes it (`scripts/transmog/`), keeping the last good copy in `node_modules/.cache/transmog` in case OpenRS2 is down. The renderer in `src/lib/osrs-model/` draws it the way the game does. The Match colours tab asks scape.fashion for items in similar colours and matches its results to ours by name (`src/lib/transmog/scape-fashion.ts`). For items scape.fashion doesn't have, it searches by the item's main colour, worked out from the model.
- **Helpers**: Utilities for formatting numbers, time, skill defaults, and related helpers reside alongside constants and models.

## Getting started

Install dependencies (Bun preferred). Once the app is started, allow a moment for the MongoDB connection to be established.

```bash
bun install
bun run dev
```

`bun run dev` listens on this computer only. `bun run dev:lan` also opens it to your local network (to try it on a phone, say). The dev server can write to the database and has no sign-in, so only use `dev:lan` on a network you trust. See [the security standard](docs/security/security-standard.md).

The first `dev` or `build` downloads the game cache (about 190MB) to build the transmog data, which takes a minute. Set `TRANSMOG_DATA=skip` to leave it out, or run `bun run extract-transmog` to refresh it on its own.

## Feedback emails

The sidenav's **Send feedback** dialog posts bug reports and change requests to `/api/feedback`, which emails them through [Resend](https://resend.com), the same provider as the contact form on jaiden.dev. Until all of these but `FEEDBACK_FROM_EMAIL` are set, the endpoint answers 503 and the dialog says feedback isn't set up yet:

- `RESEND_API_KEY`: a Resend API key.
- `FEEDBACK_EMAIL`: where feedback is sent.
- `FEEDBACK_FROM_EMAIL` (optional): the sender, on a domain verified in Resend. Defaults to Resend's test sender, `onboarding@resend.dev`, which only delivers to the Resend account's own address.
- `PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`: a [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) widget's keys. The dialog shows the check and the endpoint verifies its token before sending, so scripts can't post feedback directly. In dev both fall back to Cloudflare's always-pass test keys.

## Tooling

- Tailwind CSS 4, with its theme in `src/app.css`.
- Project configured for Bun-first workflows but compatible with Node package managers if needed.
