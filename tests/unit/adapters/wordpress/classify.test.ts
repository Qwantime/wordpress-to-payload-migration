import { classifyWordPressPage } from "#adapters/wordpress/classify.ts";

const page = (bodyClass: string, lang = "en-US") =>
  `<!doctype html><html lang="${lang}"><head></head><body class="${bodyClass}"></body></html>`;

describe("classifyWordPressPage", () => {
  it("classifies a single post as an item of collection post", () => {
    const result = classifyWordPressPage(
      page(
        "wp-singular post-template-default single single-post postid-146 single-format-standard wp-embed-responsive wp-theme-savara-lite",
      ),
    );
    expect(result).toMatchObject({
      isWordPress: true,
      kind: "item",
      postType: "post",
      objectId: "146",
      typeMarker: true,
      localeId: "en-US",
    });
  });

  it("classifies a custom post type single as an item of that type", () => {
    const result = classifyWordPressPage(
      page("wp-singular single single-gutenverse-form postid-157 wp-embed-responsive"),
    );
    expect(result).toMatchObject({ kind: "item", postType: "gutenverse-form" });
  });

  it("classifies the blog front page and a page as static", () => {
    expect(classifyWordPressPage(page("home blog wp-embed-responsive wp-theme-savara-lite"))).toMatchObject({
      kind: "static",
      typeMarker: true,
    });
    expect(
      classifyWordPressPage(page("wp-singular page-template-default page page-id-2 wp-embed-responsive")),
    ).toMatchObject({
      kind: "static",
      objectId: "2",
      typeMarker: true,
    });
  });

  it("classifies a post type archive as static", () => {
    expect(classifyWordPressPage(page("archive post-type-archive post-type-archive-project"))).toMatchObject({
      kind: "static",
    });
  });

  it.each([
    "home blog paged wp-embed-responsive paged-2 wp-theme-savara-lite",
    "archive category category-amenities category-14 wp-embed-responsive",
    "archive tag tag-luxury tag-6",
    "archive author author-dentury author-26",
    "archive date wp-embed-responsive",
    "search search-results wp-embed-responsive",
    "error404 wp-embed-responsive",
    "attachment single single-attachment postid-9 wp-embed-responsive",
  ])("excludes %s", (bodyClass) => {
    expect(classifyWordPressPage(page(bodyClass)).kind).toBe("excluded");
  });

  it("reports a page with no WordPress body class as not WordPress", () => {
    expect(classifyWordPressPage(page("landing dark")).isWordPress).toBe(false);
  });

  it("reports a WordPress page whose theme stripped the type classes as untyped", () => {
    expect(classifyWordPressPage(page("wp-embed-responsive wp-theme-bare"))).toMatchObject({
      kind: "static",
      typeMarker: false,
    });
  });

  it("omits localeId when <html> has no lang", () => {
    expect(classifyWordPressPage('<html><body class="home blog"></body></html>').localeId).toBeUndefined();
  });
});
