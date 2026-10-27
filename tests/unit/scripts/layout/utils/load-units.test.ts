import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { writeArtifact } from "#ir/artifact.ts";
import { pagesArtifact } from "#ir/pages.ts";
import type { FetchClient, FetchResponse } from "#lib/fetch/create-fetch-client/index.ts";
import { initManifest } from "#lib/manifest/index.ts";
import { openSnapshotStore } from "#lib/snapshot-store/index.ts";
import { loadUnits } from "#layout/utils/load-units.ts";

function singlePageClient(url: string): FetchClient {
  const response: FetchResponse = {
    status: 200,
    finalUrl: url,
    redirectChain: [],
    headers: { "content-type": "text/html" },
    body: Buffer.from("<html></html>"),
  };

  return {
    fetch: (requested: string) =>
      requested === url ? Promise.resolve(response) : Promise.reject(new Error(`unexpected fetch ${requested}`)),
    setCrawlDelayMs: () => undefined,
  };
}

describe("loadUnits", () => {
  it("matches base-relative routes to snapshots of a subdirectory install", async () => {
    const projectPath = await mkdtemp(join(tmpdir(), "layout-units-"));
    await initManifest(projectPath, { toolVersion: "0", sourceUrl: "https://e.com/blog" });
    await writeArtifact(projectPath, pagesArtifact, {
      provenance: "published",
      data: { pages: [{ route: "/about", kind: "static", sources: ["crawl"] }], collections: [] },
    });
    const url = "https://e.com/blog/about";
    const store = await openSnapshotStore(projectPath, singlePageClient(url));
    await store.fetchInto(url, "page");
    await store.attachDerived(url, { rendered: join("pages", "about.rendered.html") });

    const units = await loadUnits(projectPath);

    expect(units.map((unit) => unit.route)).toEqual(["/about"]);
  });
});
