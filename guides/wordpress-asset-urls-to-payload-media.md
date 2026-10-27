# WordPress asset URLs to Payload media

One WordPress upload appears under many URLs: a set of generated sizes, a `-scaled` copy of a large
original, cache-busting `?ver=` query strings, and on a multisite network two path forms for the
same file. Copying those URLs into a Payload `media` collection one-for-one gives a library where a
single photograph takes half a dozen entries. Collapsing them takes two steps: canonicalising the URL
and de-duplicating by content hash. Each catches duplicates the other cannot see.

## Which URLs are the same upload?

WordPress names each generated size by appending `-<width>x<height>` before the extension. The
`srcset` of one image on the demo template reads:

```
aerial-view-….webp            1920w   ← the original
aerial-view-…-300x148.webp     300w
aerial-view-…-768x380.webp     768w
aerial-view-…-1024x507.webp   1024w
aerial-view-…-1536x760.webp   1536w
```

The canonical URL strips the size suffix, then a `-scaled` suffix: WordPress writes `photo-scaled.jpg`
when an upload is larger than its big-image threshold, and sizes of it such as
`photo-scaled-300x200.jpg` fold to `photo.jpg` too. The query string is dropped.

On a multisite network served under a base path, the same file answers at two paths:
`/<base>/wp-content/uploads/sites/<id>/…` and the root form `/wp-content/uploads/sites/<id>/…`. On
the site's own host the root form is rewritten to the base-path form, so one upload has one canonical
URL and one stable asset id. The upload path below `/wp-content/uploads/`, such as
`sites/173/2026/03/aerial-view-….webp`, is the same in both forms and on any host, and is kept as the
asset's `platformId`.

## Why variants are folded, not skipped

A WordPress size variant's name contains the original's name, so the original can be rebuilt from
any variant. A page that uses an image only at a thumbnail size still yields the full-size original.
Skipping variants would lose that upload entirely. Folding never loses anything.

Webflow differs here: its responsive copies are skipped before anything is fetched, and only the
original URL is downloaded.

## What the normalizer does not fold

- **Edited copies** (`photo-e1700000000000.jpg`) and **`-rotated`** files. WordPress stores them as
  distinct files with their own content.
- **CDN rewrites** such as Jetpack's `i0.wp.com/<host>/…`. The host is not rewritten back to the
  site's, so the CDN URL and the direct URL stay two assets.
- **A file whose real name ends in `-<w>x<h>`**, for example `banner-1200x600.png` uploaded under
  that name. This is a known false positive: its canonical URL does not exist, the download returns
  404, and the asset is recorded as `failed`.

## Where do asset references hide?

References are collected from eight places, and each record keeps the list of the ones it was found
in: `img-src`, `img-srcset`, `background-image`, `css-url`, `lightbox-json`, `video-urls`,
`poster-url`, `og-image`. The scanner is shared with other platforms, so a source such as
`lightbox-json` simply finds nothing on WordPress.

On block themes most background images are not on the element. They sit in inline `<style>` blocks
and in the theme's stylesheets, which `css-url` covers. Alt text is collected per reference and the
most frequent non-empty value wins.

## What survives into Payload?

One media document per canonical URL, holding the downloaded bytes, the content type and size, the
SHA-256 of the content, the upload path as `platformId`, and the reconstructed original file name.
Fields on other documents point at that document's id.

After download, records with identical content hashes are collapsed by marking the later ones as
aliases of the first. This catches the same file uploaded twice under unrelated names.

An asset whose host does not resolve is recorded as `failed` instead of failing the run. On the demo
template two background images point at a designer host that no longer resolves, and both end up
`failed`.

## Source in this repository

- [`src/adapters/wordpress/media-normalize.ts`](../src/adapters/wordpress/media-normalize.ts) — size
  and `-scaled` folding, the base-path fold, the upload path
- [`src/scripts/assets/steps/media/utils/build-media-assets.ts`](../src/scripts/assets/steps/media/utils/build-media-assets.ts)
  — grouping, download, content de-duplication
- [`src/ir/assets.ts`](../src/ir/assets.ts) — the asset record and the list of reference sources

## Related

- [WordPress sections to Payload blocks](wordpress-sections-to-payload-blocks.md) — how fields point
  at media documents
