# Security standard

The rules this site's code, configuration and repository are held to. The security PR audit
(`/pr-audits:security-audit`) reads this file first and judges every PR against it; a rule here wins
over the audit's generic checklist unless following it would leave a Blocker.

Each rule is numbered so a review can cite it (for example "§3.2").

## 1. What the site is, and what an attacker wants from it

Django (formerly Aris Maye) is a public, read-mostly OSRS profitability site: SvelteKit on Netlify
(`@sveltejs/adapter-netlify`), MongoDB Atlas through Mongoose, and an hourly scheduled function that
pulls prices from the OSRS Wiki. There are no user accounts. A player's character, bank, favourites
and hidden items live in their own browser's `localStorage` and are sent to the server only as query
parameters for a calculation.

The repository is **public**, so every route and its checks are visible to anyone.

What is worth protecting, most important first:

1. **The database.** Every visitor reads item, recipe and price data from it. Anyone who can write
   to it can deface the site, plant script that runs on this origin, or wipe it.
2. **This origin.** Script that runs on the site can read each visitor's `localStorage`
   (their character and bank) and act as the site.
3. **The secrets**: the Mongo credentials, the refresh token, the Resend and Turnstile keys.
4. **Availability and cost.** Expensive routes (profit pipelines, snapshot rebuilds, OG image
   rendering) and calls to third-party APIs that ask to be used politely.
5. **Feedback submissions**, the only personal data: an optional reply-to email address.

## 2. Data classification

| Class        | What                                                                                            | Rules                                                                                                                          |
| ------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Secret       | Mongo username and password, `HOMEPAGE_REFRESH_TOKEN`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY` | Server only (§4). Never logged, never in a response, never in a commit.                                                        |
| Personal     | Feedback reply-to email and free text                                                           | Only sent on to the `FEEDBACK_EMAIL` inbox. Not logged, not stored, not sent to analytics.                                     |
| Player-local | Character name, stats, bank, favourites, hidden items                                           | Stays in the browser. May go to the server as query parameters for a calculation; the server never stores it or logs it whole. |
| Public       | Items, recipes, prices, snapshots, guides                                                       | Free to serve and cache. Still untrusted when rendered (§5).                                                                   |

## 3. Access control

There is no sign-in, so a route that changes anything, or costs real money or time, needs one of
these, decided per route and recorded in the table below:

- **Shared secret**: a token in a header, compared with `crypto.timingSafeEqual`, and the route
  answers 404 when the token isn't configured (`/api/homepage/refresh` is the pattern to copy).
- **Dev only**: the route checks `dev` from `$app/environment` and answers 404 everywhere else.
  `shouldShowDevControls()` only hides buttons; it is never the check on a route.
- **Bot check**: a Cloudflare Turnstile token verified on the server (the feedback route).

§3.1 Any new `POST`, `PUT`, `PATCH` or `DELETE` handler states which of the three it uses. A write
route with none of them is a Blocker. A `POST` that only reads, for parameters too long for an address,
counts as a read route: it takes them through `readQueryParams`, which limits the body's size.

§3.2 Hiding a button is not access control. Anything a dev-only control calls must itself be dev-only.

§3.3 Read routes may be public, but must bound their own cost (§5.4).

Current routes:

| Route                                                                                                                                  | Method | Who may call it                        |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------------------------------------- |
| `/api/osrsbox-items`                                                                                                                   | GET    | Anyone                                 |
| `/api/osrsbox-items`                                                                                                                   | POST   | Dev only (`vite dev`)                  |
| `/api/homepage/refresh`                                                                                                                | POST   | Shared secret `HOMEPAGE_REFRESH_TOKEN` |
| `/api/feedback`                                                                                                                        | POST   | Turnstile check                        |
| `/api/homepage`, `/status`, `/almost-unlocked`, `/best-xp`, `/market-pulse`                                                            | GET    | Anyone                                 |
| `/api/game-item`, `/api/game-items`, `/api/search-items`, `/api/game-item-full-tree`, `/api/game-item-timeseries`, `/api/bank-recipes` | GET    | Anyone                                 |
| `/api/game-items`, `/api/bank-recipes`                                                                                                 | POST   | Anyone: reads only, same as GET        |
| `/icons/items/[id].png`, `/og/**`, `/sitemap*.xml`, `/robots.txt`                                                                      | GET    | Anyone                                 |
| Netlify function `update-item-prices`                                                                                                  | cron   | Netlify's scheduler only (`@hourly`)   |

Update this table in the same PR that adds or changes a route.

## 4. Secrets and configuration

§4.1 Secrets are read **at run time** on the server: `$env/dynamic/private` in SvelteKit code,
`process.env` in Bun scripts and Netlify functions. Never through `import.meta.env`: Vite replaces it
with every `VITE_*` value at build time, which compiles the secret into a bundle.

§4.2 No secret ever has a `VITE_` or `PUBLIC_` name. `PUBLIC_*` is for values that are meant for
the browser (the Turnstile site key). The Mongo settings still carry `VITE_MONGO_*` names for
compatibility; `src/db/mongo.server.ts` already reads plain `MONGO_*` names first, and renaming them
on Netlify and in `.env` is an open step (see the audit report).

§4.3 Modules that hold or use a secret are server-only: they live in `src/lib/server/`, or their
file name contains `.server` (`src/db/mongo.server.ts`), so SvelteKit fails the build if client code
imports them.

§4.4 `.env` and `.env.*` stay ignored (`.gitignore`). Only `.env.example` may be committed, with
names and no values. A secret that lands in a commit is rotated, not just deleted: the repository is
public and its history is permanent.

§4.5 Configuration that only Jaiden can change lives outside the repo and is listed here:

| Setting                                                                                                                   | Where               | Notes                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_MONGO_USERNAME`, `VITE_MONGO_PASSWORD`, `VITE_MONGO_DB_CLUSTER_NAME`, `VITE_MONGO_DB_HOST`, `VITE_MONGO_DB_DB_NAME` | Netlify env, `.env` | Rename to `MONGO_*` (§4.2). Scope to Functions and Builds only.                                                                                                 |
| `HOMEPAGE_REFRESH_TOKEN`                                                                                                  | Netlify env         | 32+ random bytes.                                                                                                                                               |
| `RESEND_API_KEY`, `FEEDBACK_EMAIL`, `FEEDBACK_FROM_EMAIL`                                                                 | Netlify env         | Resend key limited to "sending access" for one domain.                                                                                                          |
| `PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`                                                                       | Netlify env         | Widget restricted to the site's hostnames in Cloudflare.                                                                                                        |
| `PRICE_SYNC_EXTRA_DBS`, `URL`                                                                                             | Netlify env         | Not secret.                                                                                                                                                     |
| Mongo Atlas database user                                                                                                 | Atlas               | The site's user has read/write on its own databases only, not `atlasAdmin`; a separate read-only user is better still for the site once writes move to scripts. |
| Atlas network access                                                                                                      | Atlas               | Netlify has no fixed egress IPs, so `0.0.0.0/0` is needed; that makes a strong, unique password the main control.                                               |

## 5. Input and output

§5.1 **Everything from the database is untrusted when rendered.** Item documents can be edited
(by the dev tool, by scripts that copy wiki data), so a value from one is treated like user input.

§5.2 **URLs from data** go into `href` or `src` only after a scheme and host check. Wiki links go
through `safeWikiUrl()` (https, `oldschool.runescape.wiki` only). `javascript:`, `data:` and
`vbscript:` are never accepted.

§5.3 **Files served from data** (icons, OG images) have an allow-listed `Content-Type`
(`ICON_CONTENT_TYPES`: PNG, GIF, JPEG, WebP), `X-Content-Type-Options: nosniff`, and, for anything
the CDN caches for a long time, `Content-Security-Policy: default-src 'none'; sandbox`. SVG and HTML
are never served from data on this origin.

§5.4 **Every public route bounds its own cost**: numeric parameters are clamped (`perPage` ≤ 200,
`limit` ≤ 150), parameters that pick a code path are checked against a fixed list, and expensive
results are cached (snapshot cache, `Netlify-CDN-Cache-Control`). A new route that runs an
aggregation or calls a third party without a bound or a cache is Should fix. Answers to a `POST`
aren't cached, so its bounds are what count: `MAX_SUPPLIES` and `MAX_QUERY_BODY_BYTES`.

§5.5 **Mongo queries** are built from typed values: a query parameter becomes a number, an
`ObjectId`, or a string compared for equality. Never pass a parsed JSON object from the request into
a filter, `$where`, `$expr` or `$function`; when request data must reach an aggregation (skill
levels, supplies), normalise it to a map of finite numbers and wrap it in `$literal`. User text that
reaches a regex goes through `escapeRegex` and is anchored or length-limited.

§5.6 **Outbound URLs** use fixed hosts. Values that go into a query string are validated (ids as
digits, enums against their list) or passed through `URLSearchParams`/`encodeURIComponent`. The
server never fetches a URL taken from a request (no SSRF).

§5.7 **HTML**: Svelte escapes by default. `{@html}` is allowed only for strings built from
constants, such as JSON-LD with `<` escaped as `\u003c`, and carries a comment saying so.
`innerHTML` and friends are not used. HTML email bodies escape every value (`escapeHtml` in
`src/lib/server/feedback.ts`).

§5.8 **Email**: values that go into a header (subject, reply-to) are single-line: control
characters and line breaks are stripped, and reply-to must be one address.

§5.9 **Errors** sent to the client are short and generic. Stack traces, driver messages, provider
messages (Resend, Mongo) and internal ids go to the function log only.

## 6. HTTP headers and caching

§6.1 Every response carries the headers in `src/lib/server/security-headers.ts` (pages and API
routes, via `src/hooks.server.ts`) and the same set from `netlify.toml` (static files). A test keeps
the two copies equal.

| Header                       | Value                                                                               |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| `Content-Security-Policy`    | `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`    |
| `X-Frame-Options`            | `DENY`                                                                              |
| `X-Content-Type-Options`     | `nosniff`                                                                           |
| `Referrer-Policy`            | `strict-origin-when-cross-origin`                                                   |
| `Permissions-Policy`         | `camera=(), microphone=(), geolocation=(), usb=(), interest-cohort=()`              |
| `Cross-Origin-Opener-Policy` | `same-origin`                                                                       |
| `Strict-Transport-Security`  | `max-age=31536000` (add `includeSubDomains; preload` once every subdomain is HTTPS) |

§6.2 **Next step, not yet enforced:** a full CSP with `script-src`. It must allow SvelteKit's inline
bootstrap (use `kit.csp` with `mode: 'auto'`), `https://challenges.cloudflare.com` (Turnstile,
script and frame), `https://ko-fi.com` (frame), `connect-src` to `https://api.wiseoldman.net`,
`https://prices.runescape.wiki` and scape.fashion, `img-src 'self' data: https:`, and
`'wasm-unsafe-eval'` if any WebAssembly runs in the browser. Ship it as
`Content-Security-Policy-Report-Only` first, check the dressing room, feedback dialog, Ko-fi panel
and charts, then enforce it.

§6.3 A response that can differ per request (query parameters from a player's bank or levels) is
never given a shared CDN cache key that ignores those parameters.

§6.4 No CORS headers. The API is for this site's own pages; if another origin ever needs it, allow
that origin by name, never `*` with credentials.

## 7. Third-party services

| Service                     | Used for                    | Rules                                                                                 |
| --------------------------- | --------------------------- | ------------------------------------------------------------------------------------- |
| OSRS Wiki prices API        | Prices, timeseries          | Descriptive `User-Agent` with contact, cache every pass-through, validate parameters. |
| Wise Old Man                | Character lookup (browser)  | Name passed through `encodeURIComponent`.                                             |
| Resend                      | Feedback email              | Server only, key never logged.                                                        |
| Cloudflare Turnstile        | Bot check on feedback       | Always verified on the server; the test secret only in `dev`.                         |
| OpenRS2 archive, GitHub raw | Transmog data at build time | https only; output is data (JSON, PNG) with numeric file names, never code.           |
| Ko-fi                       | Tip panel (iframe)          | Embedded, never given data.                                                           |

## 8. Dependencies and build

§8.1 **One package manager and one lockfile.** Bun, with `bun.lock` the only lockfile. Netlify
builds with `bun install --frozen-lockfile && bun run build` and a pinned `BUN_VERSION`
(`netlify.toml`), so a deploy installs exactly what was reviewed and fails if `package.json` and
`bun.lock` disagree. No `packageManager` field naming another tool, and no other lockfile
(`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `deno.lock`) is committed. Change `BUN_VERSION`
in the same PR as a lockfile written by a newer Bun.

§8.2 `bun audit` runs before each release, and in CI once the open advisories are worked through.
Critical and high advisories in packages that run on the server or in the browser (`@sveltejs/kit`,
`devalue`, `mongoose`, `mongodb`, `vite` while it serves dev) are fixed within a week; build-only
advisories within a month.

§8.3 New dependencies: check the name for typos of popular packages, maintenance and download
counts, and install scripts. Prefer the platform (`fetch`, `crypto`) over a package.

§8.4 Dependabot (or Renovate) opens update PRs weekly (`.github/dependabot.yml`).

## 9. Repository and GitHub

The repository is public. These are set in GitHub's settings by the owner:

- §9.1 A ruleset on `main` that is **active** (the existing "Default" ruleset is disabled): require
  a pull request, block force pushes and deletion, require CI's `verify` check
  (`.github/workflows/ci.yml`) and `deploy/netlify`.
- §9.2 Dependabot alerts and security updates on; secret scanning and push protection on (free for
  public repos); private vulnerability reporting on, so `SECURITY.md` has somewhere to point.
- §9.3 Actions: default `GITHUB_TOKEN` permissions read-only; workflows declare
  `permissions:` at the top; third-party actions pinned to a full commit SHA; no
  `pull_request_target` that checks out PR code; untrusted event text passed through `env:`, never
  interpolated into `run:`.
- §9.4 Deploy previews build from PRs and read the `osrsbox-dev` database. They must never get
  write access to production data: give previews their own, read-only Mongo user if the Netlify
  plan allows per-context variables.

## 10. Logging

§10.1 Logs carry what happened and an id, not personal data or secrets: no feedback text or email,
no full query strings with a player's bank, no connection strings, no `Authorization` headers.

§10.2 Errors from the database driver are logged by message, not by dumping the whole error object
(which can carry the connection settings).

## 11. Local development

§11.1 `bun run dev` listens on localhost only. `bun run dev:lan` opens it to the network and is for
trusted networks only: the dev server can write to the database (§3) and Vite's dev server has had
remote-code-execution advisories when exposed.

§11.2 Local `.env` should point at the dev database (`osrsbox-dev`) unless a change is meant for
production data.

## 12. PR checklist

A PR passes the security audit when, for what it touches:

- [ ] New or changed write routes name their access check (§3) and the route table is updated.
- [ ] No secret is read through `import.meta.env`, named `VITE_`/`PUBLIC_`, or imported by client code (§4).
- [ ] Data-sourced URLs and files are checked before they reach `href`, `src` or a response (§5.2, §5.3).
- [ ] Public routes bound their cost (§5.4); queries are built from typed values (§5.5).
- [ ] Errors to the client are generic (§5.9); nothing sensitive is logged (§10).
- [ ] Headers are not weakened (§6); `netlify.toml` and `security-headers.ts` still match.
- [ ] Dependency changes pass §8.3 and keep a single lockfile.
