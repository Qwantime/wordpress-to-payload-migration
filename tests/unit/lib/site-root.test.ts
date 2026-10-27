import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { initManifest } from "#lib/manifest/index.ts";
import { readSiteBasePath } from "#lib/site-root.ts";

async function projectWith(sourceUrl?: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "site-root-"));
  if (sourceUrl !== undefined) await initManifest(dir, { toolVersion: "0", sourceUrl });

  return dir;
}

describe("readSiteBasePath", () => {
  it("reads the base path from the manifest's source URL", async () => {
    expect(await readSiteBasePath(await projectWith("https://e.com/blog"))).toBe("/blog/");
  });

  it("gives / for a root source URL", async () => {
    expect(await readSiteBasePath(await projectWith("https://e.com/"))).toBe("/");
  });

  it("gives / when the project has no manifest", async () => {
    expect(await readSiteBasePath(await projectWith())).toBe("/");
  });
});
