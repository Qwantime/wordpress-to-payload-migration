# WordPress sections to Payload blocks

WordPress does have a block model: Gutenberg. It is not what reaches the published page, though.
Page builders such as Gutenverse render their own `guten-*` markup, classic themes render templates
around `the_content()`, and block comments (`<!-- wp:… -->`) are stripped from the front end. So the
published page is one tree of markup, and the "sections" an editor perceives are a
visual convention rather than a structure you can read out of it. Payload's page model is the
opposite: a page is an ordered list of typed blocks, each with its own fields. Migrating page
structure is therefore not a translation. The block model is **derived** from the rendered page,
then made explicit on the target side.

The derivation runs in three stages: name the repeated section types, record where each occurs, then
compose every route as an ordered list of those occurrences with their field values.

## Doesn't Gutenberg already give you blocks?

Not in a form you can rely on. `wp-block-*` classes are a hint about _what rendered_ a region, not a
schema:

- there is no field list, only markup;
- a reusable or synced pattern is indistinguishable from inline markup;
- a theme's template parts (`wp-block-template-part`) are layout, not content sections.

They are evidence that discovery may use, not a mapping. The Savara home page (hero, about,
features, experiences, testimonials, blog teaser, all rendered by Gutenverse) is the example of a
page whose sections only exist visually.

## How is a block type distinguished from a block instance?

A **block type** is the reusable definition: an id, a human name, a role, and an exemplar — one route
plus the node ids on it that best show what this type looks like. It optionally carries a confidence
score, and a collection key when the type exists to render items of a collection.

A **block instance** is one appearance: the route it appears on, its node ids there, its role, a
short summary, and its boundary rect. Instances are stored sharded per route.

The separation matters because a hero used on six pages must become one Payload block with six
instances, not six near-identical block definitions.

Globals are treated as a closed set rather than discovered freely: exactly two names are allowed,
`header` and `footer`. Anything shared across pages that is not one of those stays a block.

Collection item pages are decomposed differently: a collection gets a representative item and a set
of **sections** (id, role, summary, node ids, boundary), because its template is one layout reused
across every item and is authored once against that item.

## What does this become in Payload?

A `pages` collection with three fields — `title`, `slug`, and `layout`, a blocks field admitting
every discovered block type:

```ts
fields: [
  { name: "title", type: "text", required: true },
  { name: "slug", type: "text", required: true, unique: true, index: true },
  { name: "layout", type: "blocks", blocks: [/* every discovered block type */] },
];
```

Each public post type (`post`, and custom types such as the demo's `gutenverse-form`) becomes its own
Payload collection when its items share a URL prefix, grouped under `Content` in the admin, with its first text field used as the
document title and shown alongside `updatedAt` in the list view. A collection is routed under its
items' shared directory prefix, so the demo's posts are served at `/2026/02/06/[slug]`. Items spread
across several dates have no shared prefix and stay static pages at their original URLs. Routes are
relative to the install's base path, which is why the front page is served at `/`. Two field-level
rules are applied rather than inherited from the inference:

- **`slug` is always forced** to `text`, required, unique and indexed, whatever the inference
  produced. It is the field routing depends on, so it cannot be left to chance.
- **Relationship fields never carry `required`.** Seeding writes documents in an order that cannot
  guarantee a referenced document already exists, and a required relationship would make the seed
  fail on ordering rather than on data.

## Source in this repository

- [`src/ir/discovery.ts`](../src/ir/discovery.ts) — block types, instances, globals, collection
  sections
- [`src/ir/layout.ts`](../src/ir/layout.ts) — the per-route composition record and unit kinds
- [`src/scripts/generate/steps/scaffold/collections.ts`](../src/scripts/generate/steps/scaffold/collections.ts)
  — the emitted `pages` and CMS collection configs
- [`src/scripts/generate/templates/app-frontend/catch-all-page.tsx.tpl`](../src/scripts/generate/templates/app-frontend/catch-all-page.tsx.tpl)
  — route resolution

## Related

- [Reading a WordPress content model from a published site](read-wordpress-content-model-from-published-site.md)
  — where the routes and collections come from
- [Freezing a published site so the migration is verifiable](freeze-a-published-site-for-verifiable-migration.md)
  — what the anchor ids refer to
