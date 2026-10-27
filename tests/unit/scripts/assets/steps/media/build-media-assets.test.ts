import { wordpressMediaNormalizer } from "#adapters/wordpress/media-normalize.ts";
import { buildMediaAssets } from "#assets/steps/media/build-media-assets.ts";
import type { MediaAssetsData } from "#ir/assets.ts";

import { A1, A2, cdn, makeFakeStore, nullLogger, SITE, type FakeStoreConfig } from "../../fixtures/assets.ts";

async function build(config: FakeStoreConfig): Promise<MediaAssetsData> {
  return buildMediaAssets({
    store: makeFakeStore(config),
    normalizer: wordpressMediaNormalizer,
    logger: nullLogger,
  });
}

describe("buildMediaAssets", () => {
  it("merges the same asset referenced from two pages and picks the most frequent alt", async () => {
    const url = cdn(`/${SITE}/${A1}/photo.jpg`);
    const data = await build({
      pages: [
        { url: "https://site.example/", html: `<img src="${url}" alt="Home hero">` },
        {
          url: "https://site.example/about",
          html: `<img src="${url}" alt="Home hero"><div style="background-image:url('${url}')"></div>`,
        },
      ],
      assets: {
        [url]: { bytes: Buffer.from("photo-bytes"), contentType: "image/jpeg" },
      },
    });

    const photos = data.assets.filter((a) => a.canonicalUrl === url);
    expect(photos).toHaveLength(1);
    expect(photos[0]?.sources).toEqual(["background-image", "img-src"]);
    expect(photos[0]?.alt).toBe("Home hero");
    expect(photos[0]?.status).toBe("downloaded");
    expect(photos[0]?.storePath).toBeDefined();
  });

  it("folds -300x200 and -1024x683 srcset variants onto the original upload", async () => {
    const original = cdn(`/${SITE}/${A1}/project.jpg`);
    const html = `<img src="${original}" srcset="${cdn(`/${SITE}/${A1}/project-300x200.jpg`)} 300w, ${cdn(`/${SITE}/${A1}/project-1024x683.jpg`)} 1024w">`;
    const data = await build({
      pages: [{ url: "https://site.example/", html }],
      assets: { [original]: { bytes: Buffer.from("orig") } },
    });

    const images = data.assets.filter((a) => a.kind === "image");
    expect(images).toHaveLength(1);
    expect(images[0]?.canonicalUrl).toBe(original);
    expect(images[0]?.sources).toContain("img-srcset");
  });

  it("folds the -scaled copy onto the original", async () => {
    const original = cdn(`/${SITE}/${A1}/hero.jpg`);
    const data = await build({
      pages: [
        {
          url: "https://site.example/",
          html: `<img src="${cdn(`/${SITE}/${A1}/hero-scaled.jpg`)}"><img src="${original}">`,
        },
      ],
      assets: { [original]: { bytes: Buffer.from("jpg") } },
    });

    const images = data.assets.filter((a) => a.kind === "image");
    expect(images).toHaveLength(1);
    expect(images[0]?.canonicalUrl).toBe(original);
  });

  it("a page that references only a thumbnail still yields its original", async () => {
    const original = cdn(`/${SITE}/${A1}/thumb-only.jpg`);
    const data = await build({
      pages: [{ url: "https://site.example/", html: `<img src="${cdn(`/${SITE}/${A1}/thumb-only-300x200.jpg`)}">` }],
      assets: { [original]: { bytes: Buffer.from("orig") } },
    });

    const images = data.assets.filter((a) => a.kind === "image");
    expect(images).toHaveLength(1);
    expect(images[0]?.canonicalUrl).toBe(original);
    expect(images[0]?.status).toBe("downloaded");
  });

  it("marks the second asset with identical bytes as an alias of the first", async () => {
    const u1 = cdn(`/${SITE}/${A1}/one.jpg`);
    const u2 = cdn(`/${SITE}/${A2}/two.jpg`);
    const sameBytes = Buffer.from("identical");
    const data = await build({
      pages: [{ url: "https://site.example/", html: `<img src="${u1}"><img src="${u2}">` }],
      assets: {
        [u1]: { bytes: sameBytes },
        [u2]: { bytes: sameBytes },
      },
    });

    const aliased = data.assets.filter((a) => a.aliasOf !== undefined);
    expect(aliased).toHaveLength(1);
    const first = data.assets.find((a) => a.aliasOf === undefined && a.kind === "image");
    expect(aliased[0]?.aliasOf).toBe(first?.assetId);
  });

  it("records a failed download for a 404 asset without a store path", async () => {
    const url = cdn(`/${SITE}/${A1}/missing.jpg`);
    const data = await build({
      pages: [{ url: "https://site.example/", html: `<img src="${url}">` }],
      assets: { [url]: { bytes: Buffer.alloc(0), status: 404 } },
    });

    const record = data.assets.find((a) => a.canonicalUrl === url);
    expect(record?.status).toBe("failed");
    expect(record?.storePath).toBeUndefined();
    expect(record?.failureReason).toBeDefined();
  });

  it("produces a deterministic ordering regardless of traversal order", async () => {
    const u1 = cdn(`/${SITE}/${A1}/one.jpg`);
    const u2 = cdn(`/${SITE}/${A2}/two.jpg`);
    const assets = {
      [u1]: { bytes: Buffer.from("one") },
      [u2]: { bytes: Buffer.from("two") },
    };
    const forward = await build({
      pages: [{ url: "https://site.example/", html: `<img src="${u1}"><img src="${u2}">` }],
      assets,
    });
    const reverse = await build({
      pages: [{ url: "https://site.example/", html: `<img src="${u2}"><img src="${u1}">` }],
      assets,
    });

    expect(forward.assets.map((a) => a.assetId)).toEqual(reverse.assets.map((a) => a.assetId));
  });
});
