# Inventory phase

Crawling the site into the page/collection list every later stage indexes by:
static pages from the sitemap and the crawl plus one collection per post type
whose items share a URL prefix, classified and deduped. One script, one step (`inventory`).

## Step 1 · inventory (script, manifest step `inventory`)

```
pnpm tsx src/scripts/inventory/index.ts --project <projectPath> [--force]
```

Report the page and collection counts.

```json
{
   "step": "inventory",
   "status": "done" | "skipped",
   "pages": <n>,
   "collections": <n>
}
```

Deterministic work, in order:

1. Read the probe sitemap and the detect hints.
2. Collect the origin-root sitemap URLs, keeping only those under the base path.
3. Look for the subsite's own `wp-sitemap.xml` or `sitemap_index.xml` under the
   base path. Its content child sitemaps seed the crawl and name a post type;
   taxonomy and author sitemaps are skipped.
4. Crawl from the source URL, following in-scope links. Feeds, `?p=`
   shortlinks, `wp-admin`, `wp-json` and the archives (category, tag, author,
   date, search) are never fetched. Pagination pages and any other
   archive-class pages that are fetched are followed but not recorded. Each
   page is classified from its `<body>` class (`single-<type>` becomes an item
   of `<type>`, everything else static). Pages in another language are dropped
   with a warning.
5. Write `pages.json`. Its routes are relative to the site root (the front
   page is `/`). A post type becomes a collection only when its items share a
   URL directory prefix, and its `routePattern` is that prefix plus `:slug`
   (Savara `post` is `/2026/02/06/:slug`, `gutenverse-form` is
   `/gutenverse-form/:slug`). Items with no shared prefix stay static pages:
   items on several dates, items at top-level URLs (`/%postname%/`), and items
   whose directory also holds a static page.

After the script runs, look for this warning on stderr (and in the run log):

```
[warn] collection <key> has no shared URL prefix; its pages are kept as static pages
```

For each one, tell the user that post type `<key>` was kept as static pages.

**If inventory stops with "plain permalinks are not supported"**, the site
serves every page as a query string (`?p=`, `?page_id=`). Stop and tell the
user; it cannot be migrated until its permalinks are changed.

**If inventory stops with "is not the WordPress site root"**, the run was
initialised with the wrong URL. Re-run `init-project --prepare --url <the root
it names>` as a new project. Do not edit the run config.

The whole base path is crawled: there is no route allow-list, and the only ceiling
is `MAX_PAGES` from `src/lib/crawl-defaults.ts`.
