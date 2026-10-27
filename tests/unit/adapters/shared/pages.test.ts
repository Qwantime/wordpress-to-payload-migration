import { buildPagesData, type ClassifiedPage, collectionsWithoutSharedPrefix } from "#adapters/shared/pages.ts";
import { pagesDataSchema } from "#ir/pages.ts";

describe("buildPagesData", () => {
  it("merges the same route seen by sitemap and crawl into one page with sources in rank order", () => {
    const input: ClassifiedPage[] = [
      { route: "/about", kind: "static", source: "crawl" },
      { route: "/about", kind: "static", source: "sitemap" },
    ];

    const result = buildPagesData(input);

    expect(result.pages).toEqual([{ route: "/about", kind: "static", sources: ["sitemap", "crawl"] }]);
  });

  it("orders sources sitemap < crawl < searchindex regardless of input order", () => {
    const input: ClassifiedPage[] = [
      { route: "/about", kind: "static", source: "searchindex" },
      { route: "/about", kind: "static", source: "crawl" },
      { route: "/about", kind: "static", source: "sitemap" },
    ];

    const result = buildPagesData(input);

    expect(result.pages[0]?.sources).toEqual(["sitemap", "crawl", "searchindex"]);
  });

  it("groups three item pages under one collection with itemCount 3", () => {
    const input: ClassifiedPage[] = [
      {
        route: "/works/a",
        kind: "item",
        collectionKey: "works",
        slug: "a",
        source: "crawl",
      },
      {
        route: "/works/b",
        kind: "item",
        collectionKey: "works",
        slug: "b",
        source: "crawl",
      },
      {
        route: "/works/c",
        kind: "item",
        collectionKey: "works",
        slug: "c",
        source: "crawl",
      },
    ];

    const result = buildPagesData(input);

    expect(result.pages).toHaveLength(3);
    expect(result.collections).toEqual([{ key: "works", routePattern: "/works/:slug", itemCount: 3 }]);
  });

  it("keeps a top-level item route as a static page instead of a /:slug collection", () => {
    const input: ClassifiedPage[] = [
      {
        route: "/foo",
        kind: "item",
        collectionKey: "foo-collection",
        source: "crawl",
      },
    ];

    const result = buildPagesData(input);

    expect(result.collections).toEqual([]);
    expect(result.pages).toEqual([{ route: "/foo", kind: "static", sources: ["crawl"] }]);
  });

  it("produces no collection entries for static pages", () => {
    const input: ClassifiedPage[] = [
      { route: "/", kind: "static", source: "sitemap" },
      { route: "/about", kind: "static", source: "sitemap" },
    ];

    const result = buildPagesData(input);

    expect(result.collections).toEqual([]);
  });

  it('preserves the root route "/"', () => {
    const input: ClassifiedPage[] = [{ route: "/", kind: "static", source: "sitemap" }];

    const result = buildPagesData(input);

    expect(result.pages).toEqual([{ route: "/", kind: "static", sources: ["sitemap"] }]);
  });

  it("omits optional fields entirely rather than setting them to undefined", () => {
    const input: ClassifiedPage[] = [{ route: "/", kind: "static", source: "sitemap" }];

    const result = buildPagesData(input);
    const [page] = result.pages;

    expect(page).toBeDefined();
    expect("collectionKey" in (page ?? {})).toBe(false);
    expect("slug" in (page ?? {})).toBe(false);
    expect("localeId" in (page ?? {})).toBe(false);
  });

  it("takes the first defined collectionKey/slug/localeId across the group", () => {
    const input: ClassifiedPage[] = [
      { route: "/works/a", kind: "item", source: "crawl" },
      {
        route: "/works/a",
        kind: "item",
        collectionKey: "works",
        slug: "a",
        localeId: "en",
        source: "sitemap",
      },
    ];

    const result = buildPagesData(input);

    expect(result.pages[0]).toEqual({
      route: "/works/a",
      kind: "item",
      collectionKey: "works",
      slug: "a",
      localeId: "en",
      sources: ["sitemap", "crawl"],
    });
  });

  it("does not let a later record override an already-defined field", () => {
    const input: ClassifiedPage[] = [
      { route: "/works/a", kind: "item", collectionKey: "aaa", source: "crawl" },
      { route: "/works/a", kind: "item", collectionKey: "bbb", source: "sitemap" },
    ];

    const result = buildPagesData(input);

    expect(result.pages[0]?.collectionKey).toBe("aaa");
  });

  it("sorts pages by route using localeCompare", () => {
    const input: ClassifiedPage[] = [
      { route: "/zeta", kind: "static", source: "sitemap" },
      { route: "/", kind: "static", source: "sitemap" },
      { route: "/alpha", kind: "static", source: "sitemap" },
    ];

    const result = buildPagesData(input);

    expect(result.pages.map((page) => page.route)).toEqual(["/", "/alpha", "/zeta"]);
  });

  it("sorts collections by key using localeCompare", () => {
    const input: ClassifiedPage[] = [
      {
        route: "/zeta/a",
        kind: "item",
        collectionKey: "zeta",
        source: "sitemap",
      },
      {
        route: "/alpha/a",
        kind: "item",
        collectionKey: "alpha",
        source: "sitemap",
      },
    ];

    const result = buildPagesData(input);

    expect(result.collections.map((collection) => collection.key)).toEqual(["alpha", "zeta"]);
  });

  it("produces identical output regardless of input order (deterministic)", () => {
    const input: ClassifiedPage[] = [
      { route: "/about", kind: "static", source: "crawl" },
      { route: "/about", kind: "static", source: "sitemap" },
      { route: "/", kind: "static", source: "sitemap" },
      {
        route: "/works/a",
        kind: "item",
        collectionKey: "works",
        slug: "a",
        source: "crawl",
      },
      {
        route: "/works/b",
        kind: "item",
        collectionKey: "works",
        slug: "b",
        source: "crawl",
      },
      {
        route: "/works/c",
        kind: "item",
        collectionKey: "works",
        slug: "c",
        source: "searchindex",
      },
    ];
    const shuffled = [...input].reverse();

    const resultFromOriginal = buildPagesData(input);
    const resultFromShuffled = buildPagesData(shuffled);

    expect(resultFromShuffled).toEqual(resultFromOriginal);
  });

  it("produces output that satisfies pagesDataSchema", () => {
    const input: ClassifiedPage[] = [
      { route: "/", kind: "static", source: "sitemap" },
      {
        route: "/works/a",
        kind: "item",
        collectionKey: "works",
        slug: "a",
        localeId: "en",
        source: "crawl",
      },
    ];

    const result = buildPagesData(input);

    expect(() => pagesDataSchema.parse(result)).not.toThrow();
  });
});

const item = (route: string, collectionKey = "post"): ClassifiedPage => ({
  route,
  kind: "item",
  collectionKey,
  slug: route.split("/").at(-1) ?? "",
  source: "crawl",
});

describe("collections need a shared URL prefix", () => {
  it("uses the shared date directory as the prefix when every item shares one date", () => {
    const result = buildPagesData([item("/2026/02/06/a"), item("/2026/02/06/b")]);

    expect(result.collections).toEqual([{ key: "post", routePattern: "/2026/02/06/:slug", itemCount: 2 }]);
  });

  it("demotes items spread over several dates to static pages", () => {
    const result = buildPagesData([item("/2025/11/03/first"), item("/2026/02/06/second")]);

    expect(result.collections).toEqual([]);
    expect(result.pages).toEqual([
      { route: "/2025/11/03/first", kind: "static", sources: ["crawl"] },
      { route: "/2026/02/06/second", kind: "static", sources: ["crawl"] },
    ]);
  });

  it("demotes items whose directories have different depths", () => {
    const result = buildPagesData([item("/a/x"), item("/a/b/y")]);

    expect(result.collections).toEqual([]);
    expect(result.pages).toEqual([
      { route: "/a/b/y", kind: "static", sources: ["crawl"] },
      { route: "/a/x", kind: "static", sources: ["crawl"] },
    ]);
  });

  it("keeps a collection with a shared prefix next to one that is demoted", () => {
    const result = buildPagesData([
      item("/2025/11/03/first"),
      item("/2026/02/06/second"),
      item("/gutenverse-form/form-booking", "gutenverse-form"),
      item("/gutenverse-form/form-subscribe", "gutenverse-form"),
    ]);

    expect(result.collections).toEqual([
      { key: "gutenverse-form", routePattern: "/gutenverse-form/:slug", itemCount: 2 },
    ]);
    expect(result.pages.filter((page) => page.kind === "item").map((page) => page.route)).toEqual([
      "/gutenverse-form/form-booking",
      "/gutenverse-form/form-subscribe",
    ]);
  });

  it("demotes top-level items that share the root directory", () => {
    const result = buildPagesData([item("/hello-world"), item("/second-post")]);

    expect(result.collections).toEqual([]);
    expect(result.pages).toEqual([
      { route: "/hello-world", kind: "static", sources: ["crawl"] },
      { route: "/second-post", kind: "static", sources: ["crawl"] },
    ]);
  });

  it("demotes items when a static page lives directly in the collection's directory", () => {
    const result = buildPagesData([
      item("/services/x", "service"),
      item("/services/y", "service"),
      { route: "/services/web", kind: "static", source: "crawl" },
    ]);

    expect(result.collections).toEqual([]);
    expect(result.pages.every((page) => page.kind === "static")).toBe(true);
  });

  it("keeps the collection when a static page sits at the prefix itself or deeper", () => {
    const result = buildPagesData([
      item("/services/x", "service"),
      { route: "/services", kind: "static", source: "crawl" },
      { route: "/services/x/details", kind: "static", source: "crawl" },
    ]);

    expect(result.collections).toEqual([{ key: "service", routePattern: "/services/:slug", itemCount: 1 }]);
  });
});

describe("collectionsWithoutSharedPrefix", () => {
  it("lists every demoted collection key once, sorted", () => {
    const keys = collectionsWithoutSharedPrefix([
      item("/2025/11/03/first"),
      item("/2026/02/06/second"),
      item("/2026/02/06/second"),
      item("/top-level", "page-like"),
      item("/gutenverse-form/form-booking", "gutenverse-form"),
    ]);

    expect(keys).toEqual(["page-like", "post"]);
  });
});
