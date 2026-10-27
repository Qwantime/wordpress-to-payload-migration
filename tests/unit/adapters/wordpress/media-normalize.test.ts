import { wordpressMediaNormalizer, wordpressMediaNormalizerFor } from "#adapters/wordpress/media-normalize.ts";

const UPLOADS = "https://gutenverse.jegstudio.com/savara-lite/wp-content/uploads/sites/173";
const ORIGINAL = `${UPLOADS}/2026/03/aerial-view-at-the-pool-and-palm-trees-a-place.webp`;

describe("wordpressMediaNormalizer", () => {
  it("leaves an original upload unchanged", () => {
    expect(wordpressMediaNormalizer.canonicalize(ORIGINAL).canonicalUrl).toBe(ORIGINAL);
  });

  it("folds every srcset size variant onto the original", () => {
    for (const size of ["300x148", "768x380", "1024x507", "1536x760"]) {
      const variant = `${UPLOADS}/2026/03/aerial-view-at-the-pool-and-palm-trees-a-place-${size}.webp`;
      expect(wordpressMediaNormalizer.canonicalize(variant).canonicalUrl).toBe(ORIGINAL);
    }
  });

  it("folds the -scaled big-image copy and its sizes onto the original", () => {
    expect(wordpressMediaNormalizer.canonicalize(`${UPLOADS}/2026/03/hero-scaled.jpg`).canonicalUrl).toBe(
      `${UPLOADS}/2026/03/hero.jpg`,
    );
    expect(wordpressMediaNormalizer.canonicalize(`${UPLOADS}/2026/03/hero-scaled-300x200.jpg`).canonicalUrl).toBe(
      `${UPLOADS}/2026/03/hero.jpg`,
    );
  });

  it("drops cache-busting query strings from uploads", () => {
    expect(wordpressMediaNormalizer.canonicalize(`${ORIGINAL}?ver=1.0.0`).canonicalUrl).toBe(ORIGINAL);
  });

  it("never reports a variant, so a thumbnail-only reference still yields its original", () => {
    expect(wordpressMediaNormalizer.isVariant(`${UPLOADS}/2026/03/a-300x148.webp`)).toBe(false);
    expect(wordpressMediaNormalizer.isVariant(ORIGINAL)).toBe(false);
  });

  it("takes the upload path as the platform id and the original file name", () => {
    const asset = wordpressMediaNormalizer.canonicalize(
      `${UPLOADS}/2026/03/aerial-view-at-the-pool-and-palm-trees-a-place-300x148.webp`,
    );
    expect(asset.platformId).toBe("sites/173/2026/03/aerial-view-at-the-pool-and-palm-trees-a-place.webp");
    expect(asset.originalName).toBe("aerial-view-at-the-pool-and-palm-trees-a-place.webp");
  });

  it("gives the same platform id on another host or without the base path", () => {
    const other = "https://designer.example.com/savara-lite/wp-content/uploads/sites/173/2026/03/a-1024x507.webp";
    const root = "https://gutenverse.jegstudio.com/wp-content/uploads/sites/173/2026/03/a.webp";
    expect(wordpressMediaNormalizer.canonicalize(other).platformId).toBe("sites/173/2026/03/a.webp");
    expect(wordpressMediaNormalizer.canonicalize(root).platformId).toBe("sites/173/2026/03/a.webp");
  });

  it("handles a single-site upload path and non-date uploads", () => {
    const single = "https://example.com/wp-content/uploads/2024/01/logo-150x150.png";
    expect(wordpressMediaNormalizer.canonicalize(single).platformId).toBe("2024/01/logo.png");
    const font = `${UPLOADS}/fonts/gutenverse/1d810fb706623dbf112b5d9d7451bead.woff2`;
    expect(wordpressMediaNormalizer.canonicalize(font).canonicalUrl).toBe(font);
    expect(wordpressMediaNormalizer.fileName(font)).toBe("1d810fb706623dbf112b5d9d7451bead.woff2");
  });

  it("decodes and sanitizes the file name", () => {
    expect(wordpressMediaNormalizer.fileName(`${UPLOADS}/2026/03/Hero%20Image.JPG`)).toBe("hero-image.jpg");
  });

  it("leaves a url outside wp-content/uploads untouched", () => {
    const theme = "https://example.com/wp-content/themes/savara-lite/assets/img/bg-300x200.png?ver=1.0.0";
    expect(wordpressMediaNormalizer.canonicalize(theme)).toEqual({ canonicalUrl: theme });
  });
});

describe("wordpressMediaNormalizerFor", () => {
  const savara = wordpressMediaNormalizerFor("https://gutenverse.jegstudio.com/savara-lite/");

  it("folds the root form of an upload onto the base-path form, so one upload has one canonical url", () => {
    const root = "https://gutenverse.jegstudio.com/wp-content/uploads/sites/173/2026/03/a-300x148.webp";
    const based = `${UPLOADS}/2026/03/a.webp`;
    expect(savara.canonicalize(root)).toEqual(savara.canonicalize(based));
    expect(savara.canonicalize(root)).toEqual({
      canonicalUrl: based,
      platformId: "sites/173/2026/03/a.webp",
      originalName: "a.webp",
    });
  });

  it("leaves a root upload that is not a multisite upload path alone", () => {
    const shared = "https://gutenverse.jegstudio.com/wp-content/uploads/2026/03/a.webp";
    expect(savara.canonicalize(shared).canonicalUrl).toBe(shared);
  });

  it("leaves the root form on another host alone", () => {
    const foreign = "https://cdn.example.com/wp-content/uploads/2026/03/a.webp";
    expect(savara.canonicalize(foreign).canonicalUrl).toBe(foreign);
  });

  it("changes nothing for a site served from the domain root", () => {
    const rootSite = wordpressMediaNormalizerFor("https://example.com/");
    const upload = "https://example.com/wp-content/uploads/2024/01/logo.png";
    expect(rootSite.canonicalize(upload).canonicalUrl).toBe(upload);
  });
});
