import { assertSiteRoot, skipReason } from "#adapters/wordpress/scope.ts";

const ORIGIN = "https://example.com";
const BASE = "/savara-lite/";
const at = (path: string) => `${ORIGIN}${path}`;

describe("assertSiteRoot", () => {
  it("accepts a source URL that is the site root, with or without a trailing slash", () => {
    expect(() => assertSiteRoot("https://example.com/savara-lite", "/savara-lite/")).not.toThrow();
    expect(() => assertSiteRoot("https://example.com/savara-lite/", "/savara-lite/")).not.toThrow();
    expect(() => assertSiteRoot("https://example.com/", "/")).not.toThrow();
  });

  it("accepts any source URL when detection found no base path", () => {
    expect(() => assertSiteRoot("https://example.com/savara-lite")).not.toThrow();
  });

  it("rejects a deep page and names the real site root", () => {
    expect(() => assertSiteRoot("https://example.com/savara-lite/sample-page", "/savara-lite/")).toThrow(
      "https://example.com/savara-lite/",
    );
  });

  it("rejects a URL above the subsite", () => {
    expect(() => assertSiteRoot("https://example.com/", "/savara-lite/")).toThrow("https://example.com/savara-lite/");
  });
});

describe("skipReason", () => {
  it.each([
    ["/savara-lite", undefined],
    ["/savara-lite/sample-page", undefined],
    ["/savara-lite/2026/02/06/a-post", undefined],
    ["/savara-lite/page/2", undefined],
    ["/savara-lite/gutenverse-form/form-booking", undefined],
    ["/", "out-of-scope"],
    ["/other-site/page", "out-of-scope"],
    ["/savara-lite/?p=146", "query"],
    ["/savara-lite/?page_id=2", "query"],
    ["/savara-lite/?s=luxury", "query"],
    ["/savara-lite/wp-admin", "wp-internal"],
    ["/savara-lite/wp-json", "wp-internal"],
    ["/savara-lite/xmlrpc.php", "wp-internal"],
    ["/savara-lite/wp-content/uploads/sites/173/2026/08/dock.webp", "wp-internal"],
    ["/savara-lite/feed", "feed"],
    ["/savara-lite/comments/feed", "feed"],
    ["/savara-lite/2026/02/06/a-post/feed", "feed"],
    ["/savara-lite/2026/02/06/a-post/embed", "feed"],
    ["/savara-lite/brochure.pdf", "file"],
    ["/savara-lite/category/amenities", "archive"],
    ["/savara-lite/tag/luxury", "archive"],
    ["/savara-lite/author/dentury", "archive"],
    ["/savara-lite/2026", "archive"],
    ["/savara-lite/2026/02/06", "archive"],
  ])("%s -> %s", (path, reason) => {
    expect(skipReason(at(path), ORIGIN, BASE)).toBe(reason);
  });

  it("rejects another origin", () => {
    expect(skipReason("https://other.example/savara-lite/x", ORIGIN, BASE)).toBe("out-of-scope");
  });
});
