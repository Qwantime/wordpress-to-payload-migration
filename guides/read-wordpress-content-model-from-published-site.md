# Reading a WordPress content model from a published site

WordPress writes what a page is onto its `<body>` class, so the published HTML is enough to tell
posts from pages and to group items by post type. No REST call and no credentials are needed.

## How do you tell a post from a page?

| body class                       | meaning                            |
| -------------------------------- | ---------------------------------- |
| `single single-<type> postid-N`  | an item of collection `<type>`     |
| `page page-id-N`, `home`, `blog` | a static page                      |
| `post-type-archive-<type>`       | a static page (the type's listing) |

On the Savara demo a post carries `wp-singular post-template-default single single-post postid-146
single-format-standard …` and the sample page carries `wp-singular page-template-default page
page-id-2 …`. `single-format-*` names a post format, not a type, so it is ignored.

## Which pages are not content?

Archive (`archive` without `post-type-archive`), `paged`, `search`, `error404` and `attachment` pages
that do get fetched are followed for their links but never recorded. On the demo `/page/2/` is only a
`<link rel="next">`, which is not crawled; the posts it lists come from the sitemap.

Some URLs are never fetched at all: feeds and `embed` / `trackback` endpoints, any URL with a query
string (`?p=` and `?page_id=` shortlinks duplicate pretty permalinks), `wp-admin`, `wp-json`,
`wp-content` (uploads), `wp-includes`, `xmlrpc.php`, `wp-login.php`, `wp-cron.php`, `wp-signup.php`,
`wp-activate.php`, files other than `.html`, the default archive bases `category/`, `tag/`, `author/`,
`search/`, and bare date archives.

## How do you find every page?

A link crawl from the source URL, scoped to the install's base path, plus the subsite's own sitemap.
Under the base path the crawl tries the core index `wp-sitemap.xml`, then the plugin index
`sitemap_index.xml`. A child sitemap's name gives a post type: core `wp-sitemap-posts-<type>-N.xml`,
plugin `<type>-sitemap[N].xml`. Taxonomy, user and author children are skipped. That type is a
fallback, used only when a page's body carries no type class at all; when both name a type and
disagree, the body class wins and a warning is recorded.

The origin-root sitemap is not enough on a multisite subdirectory install, because the origin root
belongs to the network. On the Savara demo the core sitemap 404s, and the Yoast index is what surfaces
`/sample-page/` and the two `gutenverse-form` items, which no page links to.

## How do collections fall out of that?

Items are grouped by post type. A collection's route pattern is its items' shared directory plus
`/:slug`, because the Payload target routes each collection under one prefix. The demo's 12 posts
all sit under `/2026/02/06/`, so `post` gets `/2026/02/06/:slug`; `gutenverse-form` gets
`/gutenverse-form/:slug`. There is no shared prefix when a type's items sit in several directories
(posts on several dates, items at different depths), at the top level (`/%postname%/`, where a
`/:slug` collection would shadow every static page), or beside a static page in their directory.
Those items stay static pages at their original URLs, and the inventory warns naming the type.

## Where is the site root?

Routes are relative to the install's base path, so the Savara front page at `/savara-lite/` is `/` in
the migrated project and a post is `/2026/02/06/<slug>`. The run must be given the root URL. Detection
reads the base path from the REST discovery link; if the given URL is a page below the root or a URL
above it, the inventory stops and names the root to re-run `init-project` with.

## One language at a time

The root locale is the source page's `<html lang>`. `hreflang` alternates in another primary language
become excluded path prefixes, each with a warning. A crawled page whose `<html lang>` has another
primary language is dropped with a warning and its links are not followed.

## What is not recoverable

Custom fields and taxonomy assignments are not structured in the published HTML. Fields are inferred
from the rendered items later, by discovery and synth.

## Source in this repository

- [`src/adapters/wordpress/scope.ts`](../src/adapters/wordpress/scope.ts) — the site-root check and
  the never-fetched rules
- [`src/adapters/wordpress/classify.ts`](../src/adapters/wordpress/classify.ts) — body-class
  classification
- [`src/adapters/wordpress/sitemap.ts`](../src/adapters/wordpress/sitemap.ts) — sitemap discovery
  and child-name types
- [`src/adapters/wordpress/locale.ts`](../src/adapters/wordpress/locale.ts) — the single-locale rule
- [`src/adapters/wordpress/crawl.ts`](../src/adapters/wordpress/crawl.ts) — the crawl, its warnings
- [`src/adapters/shared/pages.ts`](../src/adapters/shared/pages.ts) — grouping items into collections
- [`src/lib/url.ts`](../src/lib/url.ts) — base-relative routes

## Related

- [Detecting WordPress from a published page](detect-wordpress-from-a-published-page.md) — the check
  that runs before this
- [WordPress sections to Payload blocks](wordpress-sections-to-payload-blocks.md) — where these
  collections and routes end up
