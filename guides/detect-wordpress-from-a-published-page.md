# Detecting WordPress from a published page

A published WordPress site identifies itself from a single page fetch, with no API access and no
credentials. The reliable evidence is not one marker but a set of them: a generator meta tag, a REST
discovery link, asset paths under `/wp-content/`, and classes WordPress writes onto the `<body>`. Any
one of these can be copied, cached, or stripped by a plugin, so a trustworthy verdict comes from
scoring several together and requiring at least one that is hard to fake.

This is how the `detect` phase in this repository gates a migration run: it scores 18 signals against
the home page and refuses to continue unless the result clears both a numeric threshold and a
structural condition. The WordPress REST API is _discovered_ (its URL is read from a `<link>`) but
never _called_.

## Which markers identify a WordPress page?

| marker                | where it appears                                                      | what it tells you                    |
| --------------------- | --------------------------------------------------------------------- | ------------------------------------ |
| generator meta        | `<meta name="generator" content="WordPress 7.1">`                     | WordPress core, and its version      |
| `api.w.org` link      | `<link rel="https://api.w.org/">` in `<head>`                         | the REST root, and so the base path  |
| `api.w.org` header    | `Link` response header with `rel="https://api.w.org/"`                | the same discovery, sent as a header |
| `/wp-content/` paths  | `themes`, `plugins` and `uploads` references                          | a WordPress install serving assets   |
| `/wp-includes/` paths | `js`, `css` and `blocks` references                                   | WordPress core assets                |
| body classes          | `wp-theme-<slug>`, `wp-embed-responsive`, `postid-<n>`, `page-id-<n>` | the active theme and the entry type  |

Next to those, the block editor leaves its own marks: the `wp-site-blocks` wrapper class, `wp-block-*`
class names, and the `global-styles-inline-css` style element. Older core features leave theirs too: the
RSD link to `xmlrpc.php?rsd`, the `wpemojiSettings` emoji loader, and the oEmbed alternate link. A real
404 response whose body carries the `error404` class is a further marker, and so are a
`Disallow: /wp-admin/` line in `robots.txt` and a core or Yoast sitemap index.

## How much evidence is enough?

Each signal carries a tier, and each tier a weight: `strong` = 3, `medium` = 2, `weak` = 1. The
registry holds 7 strong, 9 medium and 2 weak signals. A page needs a total of **6** to be called
WordPress.

**Families are capped.** Related signals are grouped, and a group contributes at most 6 regardless of
how many of its members hit. Four groups exist: `wp-publish-marks` (the generator meta and the
discovery link), `wp-assets` (the two asset paths), `wp-body-classes` (three body classes) and
`wp-blocks` (the block editor marks). A page that copied a theme's CSS hits several asset or block
signals at once without being a WordPress site, and the cap forces corroboration from an unrelated
kind of evidence.

**A pile of weak evidence is not a verdict.** Clearing 6 is necessary but not sufficient: the run also
requires at least one strong signal observable in the page's own HTML, or the one `instant` signal, a
host ending in `.wordpress.com`, which satisfies the threshold on its own. Headers, `robots.txt`, the
sitemap and the 404 page add score, but a block class and a `Disallow: /wp-admin/` line together stay
below the bar.

Two things are deliberately not signals. Cloudflare headers say nothing about the CMS, and the `?ver=`
query string is emitted by many non-WordPress build tools. Anything short of both conditions yields
`unknown`, and the migration stops rather than guessing.

## What else does detection read?

Detection records three hints alongside the verdict: the WordPress version from the generator meta,
the theme slug from the `wp-theme-<slug>` body class (or, failing that, the most frequent
`/wp-content/themes/<slug>/` path), and the base path.

The base path is the pathname of the REST discovery URL with the trailing `wp-json/` removed, read
from the head link first and the `Link` header second. A trailing `index.php` is dropped too, so
`/index.php?rest_route=/` gives `/`. A `?rest_route=` link also means the site uses plain permalinks
(`?p=123`), which are not supported: the inventory stops with that message. The base path matters
on a subdirectory or multisite install: a site served from `/savara-lite/` has every route relative
to that path, not to the origin root. The base path is the site root every route is relative to, and
the run refuses to continue when the URL it was given is not that root.

## What can detection not see?

A site whose generator meta and `/wp-content/` paths were removed by a security plugin may fall below
the threshold. A headless WordPress behind a separate frontend publishes none of these markers. Both
yield `unknown`, and the run stops rather than guessing.

## Source in this repository

- [`src/scripts/detect/signals/wordpress.ts`](../src/scripts/detect/signals/wordpress.ts) — the signal
  registry, with the exact pattern behind each one
- [`src/scripts/detect/scoring.ts`](../src/scripts/detect/scoring.ts) — weights, family cap,
  threshold, verdict
- [`src/scripts/detect/hints.ts`](../src/scripts/detect/hints.ts) — extracting the version, base path
  and theme

## Related

- [Reading a WordPress content model from a published site](read-wordpress-content-model-from-published-site.md)
  — the next step once the verdict is `wordpress`
