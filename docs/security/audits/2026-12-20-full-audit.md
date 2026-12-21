# Security audit, 2026-12-20

A full audit of the site, the repository and its GitHub settings, judged against
[the security standard](../security-standard.md). Code audited as it stands after PRs #51 (rename
to Django) and #52 (Django as the only homepage NPC), merged together on top of `main` at `54cd723`.

The report follows the PR audit protocol's summary format (`pr-audits` plugin), with each finding's
status added.

**1 blocker, 7 should-fix, 4 consider in 634 files. The blocker and 5 of the 7 should-fixes are fixed
in this PR; the rest are settings or decisions for the owner.**

## Findings

| #   | Level      | Finding                                                                                                                                                                                                                 | Where                                                                                             | Status                                                                             |
| --- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 1   | Blocker    | Anyone on the internet can add or overwrite any item in the production database. The item-upload route has no check; only its button is hidden.                                                                         | `src/routes/api/osrsbox-items/+server.ts:97`                                                      | Fixed: dev-only, 404 elsewhere (§3.2)                                              |
| 1a  | Blocker    | Through #1, a stored icon of `data:text/html;base64,…` is served by the icon route as `text/html` from this origin and cached by the CDN for a year: stored XSS that can read every visitor's saved character and bank. | `src/routes/icons/items/[id=integer].png/+server.ts:20`, `src/lib/helpers/icon-to-data-uri.ts:10` | Fixed: raster types only, `nosniff`, sandbox CSP (§5.3)                            |
| 1b  | Blocker    | Through #1, a stored `wiki_url` of `javascript:…` becomes the item page's Wiki button link.                                                                                                                             | `src/routes/items/[id=integer]/+page.svelte:89`                                                   | Fixed: `safeWikiUrl()` (§5.2)                                                      |
| 2   | Should fix | The Mongo username and password were read through `import.meta.env`, so Vite compiled them into the server bundle; any client import of `src/db/mongo.ts` would have shipped them to every visitor.                     | `src/db/mongo.ts:7`                                                                               | Fixed: run-time env, `.server` module (§4.1, §4.3); rename is a step for the owner |
| 3   | Should fix | No security headers: the site can be framed (clickjacking), and responses carry no `nosniff`, referrer or HSTS policy.                                                                                                  | `src/hooks.server.ts`, `netlify.toml`                                                             | Fixed (§6.1); full CSP is a follow-up (§6.2)                                       |
| 4   | Should fix | `bun run dev` and `preview` listened on every network interface while Vite 6.4.1 has a critical advisory for network-exposed dev servers, and the dev server can write to the database.                                 | `package.json:7`                                                                                  | Fixed: localhost by default, `dev:lan` opt-in (§11.1)                              |
| 5   | Should fix | The timeseries route put request values straight into the OSRS Wiki API's URL and had no cache, so it could be used to flood that API under this site's User-Agent.                                                     | `src/routes/api/game-item-timeseries/+server.ts:16`                                               | Fixed: validated id and timestep, cached (§5.4, §5.6)                              |
| 6   | Should fix | Feedback: line breaks in the summary went into the email subject, and Resend's own error text was returned to the submitter.                                                                                            | `src/lib/server/feedback.ts:46`, `:158`                                                           | Fixed (§5.8, §5.9)                                                                 |
| 7   | Should fix | 223 dependency advisories (5 critical, 108 high), including runtime packages: `@sveltejs/kit` 2.49.0, `devalue` 5.5.0, `mongoose` 8.20.1, `mongodb` 6.20.0.                                                             | `bun.lock`                                                                                        | Owner's decision: upgrade within ranges (§8.2)                                     |
| 8   | Should fix | Repository is public with no active branch protection (the "Default" ruleset is disabled), Dependabot alerts off, no CI.                                                                                                | GitHub settings                                                                                   | Steps for the owner (§9); `dependabot.yml` and `SECURITY.md` added                 |
| 9   | Consider   | Three lockfile signals disagree (`bun.lock`, stale `deno.lock`, `packageManager: pnpm` with no pnpm lockfile) while Netlify runs `pnpm run build`, so deploys may not install what was reviewed.                        | `package.json`, `netlify.toml:3`                                                                  | Owner's decision (§8.1)                                                            |
| 10  | Consider   | The ingredient-tree route returns its internal error text (item names and ids in a cycle) to the client.                                                                                                                | `src/routes/api/game-item-full-tree/+server.ts:61`                                                | Open; low impact, public data                                                      |
| 11  | Consider   | The Turnstile check doesn't compare the `hostname` Cloudflare returns. Restricting the widget's hostnames in Cloudflare covers it.                                                                                      | `src/lib/server/feedback.ts`                                                                      | Owner's setting (§4.5)                                                             |
| 12  | Consider   | `/api/homepage/status` is public and shows snapshot timings. Nothing sensitive; noted so it stays that way.                                                                                                             | `src/routes/api/homepage/status/+server.ts`                                                       | Accepted                                                                           |

## How #1 was confirmed

- The route's handler has no token, session or `dev` check, and SvelteKit's built-in CSRF check
  doesn't apply to JSON bodies, so any HTTP client can call it.
- The dialog that uses it is shown only when `shouldShowDevControls()` is true, which only hides the
  button (`nav-footer.svelte:23`, item page `:543`).
- Running the old `decodeIcon()` on `data:text/html;base64,PHNjcmlwdD4…` returns
  `contentType: 'text/html'`, which the icon route sends as its `Content-Type`.
- The live site was reached for reads (`/api/homepage/status` answers). A live write was not tried:
  this audit's network allows no POST to the site, and a real write would have changed production
  data. The fix makes the route a 404 in every build that isn't `vite dev`.

## Checked and fine

- Refresh token: compared in constant time, route absent when unset.
- Mongo queries: request values become numbers, `ObjectId`s or equality strings; skill levels and
  supplies are normalised to finite numbers inside `$literal`; search text is escaped before it
  becomes a regex; `perPage` and `limit` are clamped.
- No `{@html}` with data (the one use is constant JSON-LD with `<` escaped); no `innerHTML`.
- Feedback email HTML escapes every value; Turnstile is verified server-side; reply-to is one address.
- Git history (454 commits): no committed secrets, keys or `.env` files.
- Client bundle: no secret values (verified by building with canary values).
- Snapshot rebuilds triggered by `?fresh=1` are de-duplicated and claimed in Mongo, so they can't be
  stacked.
- Transmog build data: fetched over https, written as JSON/PNG with numeric names.

**Worth a look:** whether Netlify actually installs with pnpm (no lockfile) or Bun; the build log's
first lines say which.

**Standard:** `docs/security/security-standard.md`

**Not checked:** live response headers and the live POST (this audit's network can't reach the site
except through a browser); Netlify environment-variable scopes, Atlas users and network access, and
GitHub's branch-protection, Actions and secret-scanning settings (not readable with this access).
