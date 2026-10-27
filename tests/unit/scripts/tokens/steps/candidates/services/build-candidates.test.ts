import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { initManifest } from "#lib/manifest/index.ts";
import { SNAPSHOT_DIR } from "#lib/snapshot-store/paths.ts";
import { buildTokenCandidates } from "#tokens/steps/candidates/services/build-candidates.ts";
import * as collect from "#tokens/steps/candidates/services/collect.ts";

import { makeFakeStore } from "../../../../assets/fixtures/assets.ts";

async function writeSnapshotFile(projectPath: string, relative: string, content: string): Promise<void> {
  const target = join(projectPath, SNAPSHOT_DIR, relative);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}

describe("buildTokenCandidates", () => {
  it("keys page styles by base-relative routes on a base-path install", async () => {
    const projectPath = await mkdtemp(join(tmpdir(), "token-candidates-"));
    await initManifest(projectPath, { toolVersion: "0", sourceUrl: "https://e.com/blog" });

    const store = makeFakeStore({
      pages: [
        { url: "https://e.com/blog/", html: "<html></html>" },
        { url: "https://e.com/blog/about", html: "<html></html>" },
      ],
    });
    for (const [index, entry] of store.entries().entries()) {
      entry.paths.styles = `styles/${index}.json`;
      await writeSnapshotFile(projectPath, entry.paths.styles, JSON.stringify({ "mig-0": { color: "rgb(1, 2, 3)" } }));
    }

    const spy = vi.spyOn(collect, "collectFromStyles");
    await buildTokenCandidates({ projectPath, store });

    const routes = (spy.mock.calls[0]?.[0] ?? []).map((page) => page.route).sort();
    expect(routes).toEqual(["/", "/about"]);
    spy.mockRestore();
  });
});
