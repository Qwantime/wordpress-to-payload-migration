import { readManifest } from "#lib/manifest/index.ts";
import { basePathOf } from "#lib/url.ts";

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export async function readSiteBasePath(projectPath: string): Promise<string> {
  try {
    const { sourceUrl } = await readManifest(projectPath);
    return basePathOf(sourceUrl);
  } catch (error) {
    if (isMissingFile(error)) return "/";
    throw error;
  }
}
