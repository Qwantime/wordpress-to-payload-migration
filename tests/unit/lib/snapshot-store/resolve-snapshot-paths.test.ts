import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { FetchClient, FetchResponse } from "#lib/fetch/create-fetch-client/index.ts";
import { initManifest } from "#lib/manifest/index.ts";
import { openSnapshotStore } from "#lib/snapshot-store/index.ts";
import { resolveSnapshotPaths } from "#lib/snapshot-store/resolve-snapshot-paths.ts";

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

describe("resolveSnapshotPaths", () => {
  it("returns empty paths for a route without a snapshot entry", async () => {
    const projectPath = await mkdtemp(join(tmpdir(), "read-captures-"));
    await mkdir(join(projectPath, ".migration/snapshot"), { recursive: true });
    await writeFile(
      join(projectPath, ".migration/snapshot/index.json"),
      JSON.stringify({ schemaVersion: 2, entries: {} }),
    );
    const paths = await resolveSnapshotPaths(projectPath, "/missing");
    expect(paths).toEqual({ renderedHtmlPath: "", stylesPath: "" });
  });

  it("resolves a base-relative route against the manifest's site root", async () => {
    const projectPath = await mkdtemp(join(tmpdir(), "read-captures-"));
    await initManifest(projectPath, { toolVersion: "0", sourceUrl: "https://e.com/blog" });
    const url = "https://e.com/blog/about";
    const store = await openSnapshotStore(projectPath, singlePageClient(url));
    await store.fetchInto(url, "page");
    await store.attachDerived(url, { rendered: join("pages", "about.rendered.html") });

    const paths = await resolveSnapshotPaths(projectPath, "/about");

    expect(paths.renderedHtmlPath).toBe(join(projectPath, ".migration/snapshot", "pages", "about.rendered.html"));
  });
});
